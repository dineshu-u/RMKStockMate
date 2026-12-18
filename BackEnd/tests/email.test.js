const { test } = require('node:test');
const assert = require('node:assert/strict');
const dns = require('dns');
const nodemailer = require('nodemailer');
const {
  resolveSmtpConfig,
  resolveHostIps,
  buildEndpointAttempts,
  isTransientConnectionError,
  getLastWorkingEndpoint,
  clearLastWorkingEndpoint,
  withIpRetry,
  sendEmail,
} = require('../utils/email');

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

// --- Resilient sending (sendEmail IP retry) ---

function stubTransport(behaviour) {
  clearLastWorkingEndpoint();
  const calls = [];
  const originalCreate = nodemailer.createTransport;
  const originalResolve4 = dns.promises.resolve4;
  nodemailer.createTransport = (config) => {
    calls.push({ ...config });
    return {
      sendMail: async () => behaviour(calls.length, config),
      close: () => {},
    };
  };
  dns.promises.resolve4 = async () => ['192.0.2.1', '192.0.2.2'];
  return {
    calls,
    restore() {
      nodemailer.createTransport = originalCreate;
      dns.promises.resolve4 = originalResolve4;
    },
  };
}

function withSmtpEnv(fn) {
  const saved = {
    EMAIL_HOST: process.env.EMAIL_HOST,
    EMAIL_PORT: process.env.EMAIL_PORT,
    EMAIL_SECURE: process.env.EMAIL_SECURE,
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_APP_PASSWORD: process.env.EMAIL_APP_PASSWORD,
  };
  process.env.EMAIL_HOST = 'smtp.gmail.com';
  process.env.EMAIL_PORT = '465';
  process.env.EMAIL_SECURE = 'true';
  process.env.EMAIL_USER = 'user@gmail.com';
  process.env.EMAIL_APP_PASSWORD = 'secret';
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

test('sendEmail retries the next resolved IPv4 after a transient timeout', async () => {
  const stub = stubTransport((attempt) => {
    if (attempt === 1) {
      const err = new Error('connect ETIMEDOUT 192.0.2.1:465');
      err.code = 'ETIMEDOUT';
      err.command = 'CONN';
      throw err;
    }
    return { messageId: 'ok-2' };
  });
  try {
    const res = await withSmtpEnv(() =>
      sendEmail({ to: 'rcpt@example.com', subject: 's', text: 't' })
    );
    assert.equal(res.messageId, 'ok-2');
    assert.equal(stub.calls.length, 2);
    // Phase 1 is port 587: first IP, then the next IP on the same port.
    assert.equal(stub.calls[0].host, '192.0.2.1');
    assert.equal(stub.calls[1].host, '192.0.2.2');
    for (const cfg of stub.calls) {
      assert.equal(cfg.port, 587);
      assert.equal(cfg.secure, false);
      assert.equal(cfg.tls.servername, 'smtp.gmail.com');
      assert.equal(cfg.connectionTimeout, 4000);
      assert.equal(cfg.greetingTimeout, 4000);
      assert.equal(cfg.socketTimeout, 20000);
      assert.equal(cfg.family, 4);
    }
  } finally {
    stub.restore();
  }
});

test('buildEndpointAttempts: Phase 1 port 587 across IPs first, then Phase 2 port 465, all unique', () => {
  const cfg465 = resolveSmtpConfig({ ...base, EMAIL_PORT: '465', EMAIL_SECURE: 'true' });
  assert.deepEqual(buildEndpointAttempts(['192.0.2.1', '192.0.2.2'], cfg465), [
    { ip: '192.0.2.1', port: 587, secure: false, requireTLS: true },
    { ip: '192.0.2.2', port: 587, secure: false, requireTLS: true },
    { ip: '192.0.2.1', port: 465, secure: true, requireTLS: false },
    { ip: '192.0.2.2', port: 465, secure: true, requireTLS: false },
  ]);

  const cfg587 = resolveSmtpConfig({ ...base, EMAIL_PORT: '587', EMAIL_SECURE: 'false' });
  const attempts587 = buildEndpointAttempts(['192.0.2.1'], cfg587);
  assert.deepEqual(
    attempts587.map((a) => `${a.ip}:${a.port}:${a.secure}`),
    ['192.0.2.1:587:false', '192.0.2.1:465:true']
  );
});

test('sendEmail cycles IPs within Phase 1 (587) before succeeding', async () => {
  const stub = stubTransport((attempt) => {
    if (attempt <= 2) {
      const err = new Error(`connect EHOSTUNREACH attempt ${attempt}`);
      err.code = 'EHOSTUNREACH';
      err.command = 'CONN';
      throw err;
    }
    return { messageId: 'ok-alt-port' };
  });
  try {
    const res = await withSmtpEnv(() =>
      sendEmail({ to: 'rcpt@example.com', subject: 's', text: 't' })
    );
    assert.equal(res.messageId, 'ok-alt-port');
    assert.deepEqual(
      stub.calls.map((c) => `${c.host}:${c.port}:${c.secure}`),
      ['192.0.2.1:587:false', '192.0.2.2:587:false', '192.0.2.1:587:false']
    );
  } finally {
    stub.restore();
  }
});

test('sendEmail does not retry on EAUTH and fails fast with a clear message', async () => {
  const stub = stubTransport(() => {
    const err = new Error('Invalid login: 535 BadCredentials');
    err.code = 'EAUTH';
    err.command = 'CONN';
    throw err;
  });
  try {
    await assert.rejects(
      withSmtpEnv(() => sendEmail({ to: 'rcpt@example.com', subject: 's', text: 't' })),
      (err) => {
        assert.equal(err.code, 'EAUTH');
        assert.match(err.message, /authentication failed/i);
        assert.match(err.message, /EMAIL_USER/);
        return true;
      }
    );
    assert.equal(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});

test('resolveHostIps falls back to the hostname when DNS fails', async () => {
  const originalResolve4 = dns.promises.resolve4;
  dns.promises.resolve4 = async () => {
    const err = new Error('getaddrinfo ENOTFOUND');
    err.code = 'ENOTFOUND';
    throw err;
  };
  try {
    assert.deepEqual(await resolveHostIps('smtp.gmail.com'), ['smtp.gmail.com']);
  } finally {
    dns.promises.resolve4 = originalResolve4;
  }
});

test('only connection-stage network errors are transient', () => {
  assert.equal(isTransientConnectionError({ code: 'ETIMEDOUT', command: 'CONN' }), true);
  assert.equal(isTransientConnectionError({ code: 'ESOCKET', command: 'CONN' }), true);
  assert.equal(isTransientConnectionError({ code: 'ECONNRESET' }), true);
  assert.equal(isTransientConnectionError({ code: 'EAUTH', command: 'CONN' }), false);
  assert.equal(isTransientConnectionError({ code: 'ESOCKET', command: 'Data' }), false);
});

test('Phase 1 cycles IPs on port 587 and records the working endpoint', async () => {
  const stub = stubTransport((attempt, config) => {
    if (config.host === '192.0.2.1' && config.port === 587) {
      const err = new Error('connect ETIMEDOUT 192.0.2.1:587');
      err.code = 'ETIMEDOUT';
      err.command = 'CONN';
      throw err;
    }
    return { messageId: 'ok-587' };
  });
  try {
    const res = await withSmtpEnv(() =>
      sendEmail({ to: 'rcpt@example.com', subject: 's', text: 't' })
    );
    assert.equal(res.messageId, 'ok-587');
    assert.deepEqual(
      stub.calls.map((c) => `${c.host}:${c.port}:${c.secure}`),
      ['192.0.2.1:587:false', '192.0.2.2:587:false']
    );
    assert.deepEqual(getLastWorkingEndpoint(), {
      ip: '192.0.2.2',
      port: 587,
      secure: false,
    });
  } finally {
    stub.restore();
    clearLastWorkingEndpoint();
  }
});

test('withIpRetry switches to port 465 only after the Phase 1 (587) budget expires', async () => {
  const stub = stubTransport((attempt, config) => {
    if (config.port === 587) {
      const err = new Error('connect ETIMEDOUT');
      err.code = 'ETIMEDOUT';
      err.command = 'CONN';
      throw err;
    }
    return { messageId: 'ok-465' };
  });
  try {
    const res = await withSmtpEnv(() =>
      withIpRetry((t) => t.sendMail({ to: 'rcpt@example.com' }), {
        phaseDurationMs: 1200,
        retryDelayMs: 10,
      })
    );
    assert.equal(res.messageId, 'ok-465');
    const ports = stub.calls.map((c) => c.port);
    const first465 = ports.indexOf(465);
    assert.ok(first465 > 0, 'expected several 587 attempts before switching to 465');
    assert.ok(ports.slice(0, first465).every((port) => port === 587));
    assert.equal(stub.calls[first465].host, '192.0.2.1');
    assert.ok(stub.calls.every((c) => c.connectionTimeout <= 4000));
    assert.ok(stub.calls.every((c) => c.greetingTimeout <= 4000));
    assert.ok(stub.calls.every((c) => c.socketTimeout === 20000));
  } finally {
    stub.restore();
    clearLastWorkingEndpoint();
  }
});

test('withIpRetry throws a clear both-ports-timed-out error when every attempt fails', async () => {
  const stub = stubTransport(() => {
    const err = new Error('connect ETIMEDOUT');
    err.code = 'ETIMEDOUT';
    err.command = 'CONN';
    throw err;
  });
  try {
    await assert.rejects(
      withSmtpEnv(() =>
        withIpRetry((t) => t.sendMail({ to: 'rcpt@example.com' }), {
          phaseDurationMs: 600,
          retryDelayMs: 10,
        })
      ),
      (err) => {
        assert.match(err.message, /both port 587 and port 465 timed out/);
        assert.equal(err.code, 'ETIMEDOUT');
        return true;
      }
    );
  } finally {
    stub.restore();
    clearLastWorkingEndpoint();
  }
});
