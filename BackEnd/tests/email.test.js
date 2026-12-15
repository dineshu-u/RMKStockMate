const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveSmtpConfig } = require('../utils/email');

const base = {
  EMAIL_HOST: 'smtp.gmail.com',
  EMAIL_USER: 'user@gmail.com',
  EMAIL_APP_PASSWORD: 'secret',
};

test('port 587 + EMAIL_SECURE=true (the reported misconfiguration) resolves to STARTTLS', () => {
  const cfg = resolveSmtpConfig({ ...base, EMAIL_PORT: '587', EMAIL_SECURE: 'true' });
  assert.equal(cfg.port, 587);
  assert.equal(cfg.secure, false);
  assert.equal(cfg.requireTLS, true);
});

test('port 587 + EMAIL_SECURE=false stays STARTTLS', () => {
  const cfg = resolveSmtpConfig({ ...base, EMAIL_PORT: '587', EMAIL_SECURE: 'false' });
  assert.equal(cfg.secure, false);
  assert.equal(cfg.requireTLS, true);
});

test('port 465 uses implicit TLS even if EMAIL_SECURE=false', () => {
  const cfg = resolveSmtpConfig({ ...base, EMAIL_PORT: '465', EMAIL_SECURE: 'false' });
  assert.equal(cfg.secure, true);
  assert.equal(cfg.requireTLS, false);
});

test('defaults to port 465 with implicit TLS when EMAIL_PORT is unset', () => {
  const cfg = resolveSmtpConfig({ ...base });
  assert.equal(cfg.port, 465);
  assert.equal(cfg.secure, true);
});

test('non-standard ports honour EMAIL_SECURE', () => {
  assert.equal(resolveSmtpConfig({ ...base, EMAIL_PORT: '2525', EMAIL_SECURE: 'true' }).secure, true);
  assert.equal(resolveSmtpConfig({ ...base, EMAIL_PORT: '2525', EMAIL_SECURE: 'false' }).secure, false);
});

test('auth values come from the environment', () => {
  const cfg = resolveSmtpConfig({ ...base, EMAIL_PORT: '587', EMAIL_SECURE: 'false' });
  assert.equal(cfg.host, 'smtp.gmail.com');
  assert.deepEqual(cfg.auth, { user: 'user@gmail.com', pass: 'secret' });
});
