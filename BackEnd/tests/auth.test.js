const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { requireAuth } = require('../middleware/auth');

const SECRET = 'test-secret-for-auth-tests';
const originalSecret = process.env.JWT_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

function runMiddleware(headers) {
  const req = { headers };
  let statusCode;
  let body;
  let nextCalled = false;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  requireAuth(req, res, () => {
    nextCalled = true;
  });
  return { req, statusCode, body, nextCalled };
}

test('missing Authorization header -> 401 Authentication required', () => {
  process.env.JWT_SECRET = SECRET;
  const { statusCode, body, nextCalled } = runMiddleware({});
  assert.equal(statusCode, 401);
  assert.deepEqual(body, { error: 'Authentication required' });
  assert.equal(nextCalled, false);
});

test('malformed Authorization scheme -> 401', () => {
  process.env.JWT_SECRET = SECRET;
  const token = jwt.sign({ id: 1, role: 'Admin' }, SECRET, { expiresIn: '1h' });
  assert.equal(runMiddleware({ authorization: token }).statusCode, 401);
  assert.equal(runMiddleware({ authorization: `Basic ${token}` }).statusCode, 401);
  assert.equal(runMiddleware({ authorization: 'Bearer' }).statusCode, 401);
});

test('valid token passes and populates req.user', () => {
  process.env.JWT_SECRET = SECRET;
  const token = jwt.sign({ id: 7, role: 'Admin', uname: 'boss' }, SECRET, { expiresIn: '1h' });
  const { req, nextCalled } = runMiddleware({ authorization: `Bearer ${token}` });
  assert.equal(nextCalled, true);
  assert.equal(req.user.id, 7);
  assert.equal(req.user.role, 'Admin');
});

test('expired token -> 401', () => {
  process.env.JWT_SECRET = SECRET;
  const token = jwt.sign(
    { id: 7, exp: Math.floor(Date.now() / 1000) - 60 },
    SECRET
  );
  const { statusCode, body, nextCalled } = runMiddleware({
    authorization: `Bearer ${token}`,
  });
  assert.equal(statusCode, 401);
  assert.deepEqual(body, { error: 'Authentication required' });
  assert.equal(nextCalled, false);
});

test('token signed with a different secret -> 401', () => {
  process.env.JWT_SECRET = SECRET;
  const token = jwt.sign({ id: 7 }, 'wrong-secret', { expiresIn: '1h' });
  assert.equal(
    runMiddleware({ authorization: `Bearer ${token}` }).statusCode,
    401
  );
});

test('missing JWT_SECRET -> 500 (fail closed, no hardcoded fallback)', () => {
  delete process.env.JWT_SECRET;
  const token = jwt.sign({ id: 7 }, SECRET, { expiresIn: '1h' });
  const { statusCode, nextCalled } = runMiddleware({
    authorization: `Bearer ${token}`,
  });
  assert.equal(statusCode, 500);
  assert.equal(nextCalled, false);
});
