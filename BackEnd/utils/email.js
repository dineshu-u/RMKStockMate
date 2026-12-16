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

const MAX_SEND_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

const TRANSIENT_CONNECT_CODES = [
  'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'ECONNREFUSED',
  'ECONNECTION', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND',
];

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

async function withIpRetry(action) {
  const baseConfig = resolveSmtpConfig();
  const emailHost = baseConfig.host;
  const ips = await resolveHostIps(emailHost);

  let lastError;
  for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt++) {
    const ip = ips[(attempt - 1) % ips.length];
    const config = {
      ...baseConfig,
      host: ip,
      family: 4,
      // SNI/cert verification against the real hostname while dialing the IP.
      tls: { servername: emailHost },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    };

    const transporterForAttempt = nodemailer.createTransport(config);
    try {
      return await action(transporterForAttempt);
    } catch (error) {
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
      if (!isTransientConnectionError(error) || attempt === MAX_SEND_ATTEMPTS) {
        throw error;
      }
      console.warn(
        `[email] Attempt ${attempt}/${MAX_SEND_ATTEMPTS} via ${ip}:${config.port} failed ` +
          `(${error.code || error.message}); retrying next IP in ${RETRY_DELAY_MS / 1000}s...`
      );
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    } finally {
      try {
        if (typeof transporterForAttempt.close === 'function') transporterForAttempt.close();
      } catch (_) {
        // Closing an idle/failed transport is best-effort.
      }
    }
  }
  throw lastError;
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

  return withIpRetry((t) => t.sendMail(mailOptions));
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
  isTransientConnectionError,
  verifyTransporter,
  sendEmail,
  generateReportFilename
};
