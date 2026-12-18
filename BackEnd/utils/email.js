const nodemailer = require('nodemailer');
const dns = require('dns');

let transporter = null;

/**
 * Resolve SMTP settings from the environment.
 *
 * Port and `secure` must agree, otherwise the connection fails before
 * anything is sent with an opaque TLS error such as:
 *   "tls_validate_record_header:wrong version number" (ESOCKET)
 *
 *   - Port 465 -> implicit TLS from the first byte  -> secure: true
 *   - Port 587 -> plain SMTP, then STARTTLS upgrade -> secure: false
 *   - Port 25  -> plain SMTP, then STARTTLS upgrade -> secure: false
 *
 * For these well-known ports the port wins over EMAIL_SECURE (with a
 * warning), so a mismatched .env (e.g. 587 + EMAIL_SECURE=true) still
 * connects instead of failing. For any other port EMAIL_SECURE is honoured.
 */
function resolveSmtpConfig(env = process.env) {
  const host = (env.EMAIL_HOST || 'smtp.gmail.com').trim();
  let port = parseInt(env.EMAIL_PORT || '465', 10);
  if (Number.isNaN(port)) port = 465;

  let secure;
  if (port === 465) {
    secure = true;
  } else if (port === 587 || port === 25) {
    secure = false;
  } else {
    secure = env.EMAIL_SECURE === 'true';
  }

  const explicitSecure = env.EMAIL_SECURE;
  if (
    explicitSecure !== undefined &&
    explicitSecure !== '' &&
    (explicitSecure === 'true') !== secure
  ) {
    console.warn(
      `[email] EMAIL_SECURE=${explicitSecure} conflicts with EMAIL_PORT=${port}; ` +
        `using secure=${secure} (port 465 = implicit TLS, port 587/25 = STARTTLS). ` +
        'Fix .env so EMAIL_SECURE matches the port.'
    );
  }

  return {
    host,
    port,
    secure,
    family: 4,
    // On STARTTLS ports (587/25) require the upgrade before sending auth.
    requireTLS: port === 587 || port === 25,
    auth: {
      user: (env.EMAIL_USER || '').trim(),
      pass: env.EMAIL_APP_PASSWORD,
    },
  };
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport(resolveSmtpConfig());
  }
  return transporter;
}

// ---------------------------------------------------------------------
// Resilient sending: cycle through every IPv4 address of the SMTP host.
// Some networks intermittently cannot reach one Gmail IP/port route
// (ETIMEDOUT / EHOSTUNREACH / ESOCKET at connect time), which used to
// fail the whole send. Retrying the next IP automatically means the
// user never has to click "Send" a second time.
// ---------------------------------------------------------------------

// Two-phase budget: up to ~10s on port 587, then ~10s on port 465.
const PHASE_DURATION_MS = 10000;
const ATTEMPT_TIMEOUT_CAP_MS = 4000;
const MIN_REMAINING_MS = 500;
const RETRY_DELAY_MS = 500;

// Last endpoint that delivered successfully, remembered in memory so the
// next send tries it first (Attempt 1) instead of re-hitting a blocked
// IP/port. Cleared automatically if it later fails.
let lastWorkingEndpoint = null;

function getLastWorkingEndpoint() {
  return lastWorkingEndpoint;
}

function clearLastWorkingEndpoint() {
  lastWorkingEndpoint = null;
}

// Only these transient network/socket errors are retried (on the next
// endpoint). EAUTH and all other errors fail fast without retrying.
const TRANSIENT_CONNECT_CODES = [
  'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'ECONNREFUSED', 'EHOSTUNREACH',
];

/**
 * Ordered, de-duplicated endpoint attempts for a host:
 *   1. configured port (465/secure:true or 587/secure:false) across every IP
 *   2. alternate port (587<->465) across every IP, as fallback
 * Cycling distinct IPs first means the same ip:port is never retried
 * back-to-back (unless it is genuinely the only candidate).
 */
function buildEndpointAttempts(ips, baseConfig) {
  const primaryPort = baseConfig.port;
  // Phase order is fixed: 587 first, then 465 (see withIpRetry). A custom
  // configured port keeps its own single-phase list.
  const ports =
    primaryPort === 465 || primaryPort === 587 ? [587, 465] : [primaryPort];

  const seen = new Set();
  const attempts = [];
  for (const port of ports) {
    const secure = port === 465 ? true : port === 587 ? false : baseConfig.secure;
    for (const ip of ips) {
      const key = `${ip}:${port}`;
      if (seen.has(key)) continue;
      seen.add(key);
      attempts.push({
        ip,
        port,
        secure,
        requireTLS: port === 587 || port === 25,
      });
    }
  }
  return attempts;
}

/**
 * True only for failures while establishing the SMTP connection
 * (nodemailer command 'CONN'), where the server never accepted the
 * message — safe to retry without risking a duplicate email.
 */
function isTransientConnectionError(error) {
  if (!error) return false;
  if (error.command && error.command !== 'CONN') return false;
  return TRANSIENT_CONNECT_CODES.includes(error.code);
}

async function resolveHostIps(host) {
  try {
    const ips = await dns.promises.resolve4(host);
    return Array.isArray(ips) && ips.length ? ips : [host];
  } catch (error) {
    console.warn(
      `[email] DNS resolve4 failed for ${host} (${error.code || error.message}); using hostname directly.`
    );
    return [host];
  }
}

async function withIpRetry(
  action,
  {
    logSent = false,
    phaseDurationMs = PHASE_DURATION_MS,
    attemptTimeoutCapMs = ATTEMPT_TIMEOUT_CAP_MS,
    retryDelayMs = RETRY_DELAY_MS,
  } = {}
) {
  const baseConfig = resolveSmtpConfig();
  const emailHost = baseConfig.host;
  const ips = await resolveHostIps(emailHost);

  // Phase 1: port 587 (STARTTLS) for up to phaseDurationMs, cycling IPs.
  // Phase 2: port 465 (implicit TLS) for up to phaseDurationMs, cycling IPs.
  // A custom configured port (neither 465 nor 587) keeps a single phase.
  const phases =
    baseConfig.port === 465 || baseConfig.port === 587
      ? [
          { port: 587, secure: false },
          { port: 465, secure: true },
        ]
      : [{ port: baseConfig.port, secure: baseConfig.secure }];

  const overallStart = Date.now();
  let lastError = null;
  let globalAttempt = 0;

  for (let phaseIndex = 0; phaseIndex < phases.length; phaseIndex++) {
    const phase = phases[phaseIndex];
    const phaseEnd = Date.now() + phaseDurationMs;
    let phaseAttempt = 0;

    while (true) {
      const remainingMs = phaseEnd - Date.now();
      if (remainingMs < MIN_REMAINING_MS) break;

      phaseAttempt += 1;
      globalAttempt += 1;
      const ip = ips[(phaseAttempt - 1) % ips.length];
      const attemptTimeout = Math.min(attemptTimeoutCapMs, remainingMs);
      const config = {
        ...baseConfig,
        host: ip,
        port: phase.port,
        secure: phase.secure,
        requireTLS: phase.port === 587 || phase.port === 25,
        family: 4,
        // SNI/cert verification against the real hostname while dialing the IP.
        tls: { servername: emailHost },
        connectionTimeout: attemptTimeout,
        greetingTimeout: attemptTimeout,
        socketTimeout: 20000,
      };

      const transporterForAttempt = nodemailer.createTransport(config);
      try {
        const result = await action(transporterForAttempt);
        lastWorkingEndpoint = { ip, port: phase.port, secure: phase.secure };
        if (logSent) {
          console.log(
            `[email] Sent via ${ip}:${phase.port} (secure=${phase.secure}) on attempt ${globalAttempt} (${Date.now() - overallStart}ms)`
          );
        }
        return result;
      } catch (error) {
        if (
          lastWorkingEndpoint &&
          lastWorkingEndpoint.ip === ip &&
          lastWorkingEndpoint.port === phase.port
        ) {
          clearLastWorkingEndpoint();
        }

        if (error && error.code === 'EAUTH') {
          // Wrong credentials will never succeed on retry — fail fast.
          const authError = new Error(
            `Email authentication failed for "${baseConfig.auth.user || emailHost}". ` +
              'Please check EMAIL_USER and EMAIL_APP_PASSWORD in BackEnd/.env.'
          );
          authError.code = 'EAUTH';
          authError.cause = error;
          throw authError;
        }

        lastError = error;
        if (!isTransientConnectionError(error)) {
          throw error;
        }

        const remainingAfter = phaseEnd - Date.now();
        const willRetry =
          remainingAfter >= MIN_REMAINING_MS || phaseIndex < phases.length - 1;
        if (willRetry) {
          console.warn(
            `[email] Port ${phase.port} attempt ${phaseAttempt} via ${ip} failed (${error.code || error.message}); retrying...`
          );
        }
        if (remainingAfter < MIN_REMAINING_MS) break;
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(retryDelayMs, remainingAfter))
        );
      } finally {
        try {
          if (typeof transporterForAttempt.close === 'function') transporterForAttempt.close();
        } catch (_) {
          // Closing an idle/failed transport is best-effort.
        }
      }
    }
  }

  const phasePorts = phases.map((p) => p.port).join(' and port ');
  const timeoutError = new Error(
    `Email delivery failed: both port ${phasePorts} timed out after about ${
      (phases.length * phaseDurationMs) / 1000
    } seconds${lastError ? ` (last error: ${lastError.code || lastError.message})` : ''}.`
  );
  timeoutError.code = lastError?.code;
  timeoutError.cause = lastError;
  throw timeoutError;
}

async function verifyTransporter() {
  return withIpRetry((t) => t.verify());
}

async function sendEmail({ to, subject, text, html, attachments }) {
  const mailOptions = {
    from: (process.env.EMAIL_USER || '').trim(),
    to,
    subject,
    text,
    html,
    attachments
  };

  return withIpRetry((t) => t.sendMail(mailOptions), { logSent: true });
}

function generateReportFilename(reportType, dateRange) {
  const timestamp = new Date().toISOString().split('T')[0];
  const safeType = reportType.toLowerCase().replace(/\s+/g, '_');
  return `RMKStockMate_${safeType}_${dateRange || timestamp}.pdf`;
}

module.exports = {
  getTransporter,
  resolveSmtpConfig,
  resolveHostIps,
  buildEndpointAttempts,
  getLastWorkingEndpoint,
  clearLastWorkingEndpoint,
  withIpRetry,
  isTransientConnectionError,
  verifyTransporter,
  sendEmail,
  generateReportFilename
};
