// Shared JWT storage + validity helpers.
//
// The token is stored in localStorage (canonical) and mirrored to
// sessionStorage for compatibility with older code that read it from
// there. Validity here is a UX gate only (expiry check) — the backend
// remains the authority and verifies the signature on every request.

const TOKEN_KEY = 'token';

export function getToken() {
  try {
    return (
      window.localStorage.getItem(TOKEN_KEY) ||
      window.sessionStorage.getItem(TOKEN_KEY)
    );
  } catch (_) {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch (_) {}
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch (_) {}
}

export function clearAuth() {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      storage.removeItem(TOKEN_KEY);
      storage.removeItem('role');
      storage.removeItem('uname');
    } catch (_) {}
  }
}

// Safely decode a JWT payload (no signature verification on the client).
export function decodeTokenPayload(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    return JSON.parse(window.atob(padded));
  } catch (_) {
    return null;
  }
}

export function isTokenValid(token = getToken()) {
  if (!token) return false;
  const payload = decodeTokenPayload(token);
  if (!payload) return false;
  if (payload.exp === undefined) return true; // non-expiring token shape
  return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now();
}

export function authFetchHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
