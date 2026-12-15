const nodemailer = require('nodemailer');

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

async function verifyTransporter() {
  const t = getTransporter();
  await t.verify();
}

async function sendEmail({ to, subject, text, html, attachments }) {
  const t = getTransporter();

  const mailOptions = {
    from: (process.env.EMAIL_USER || '').trim(),
    to,
    subject,
    text,
    html,
    attachments
  };

  return await t.sendMail(mailOptions);
}

function generateReportFilename(reportType, dateRange) {
  const timestamp = new Date().toISOString().split('T')[0];
  const safeType = reportType.toLowerCase().replace(/\s+/g, '_');
  return `RMKStockMate_${safeType}_${dateRange || timestamp}.pdf`;
}

module.exports = {
  getTransporter,
  resolveSmtpConfig,
  verifyTransporter,
  sendEmail,
  generateReportFilename
};
