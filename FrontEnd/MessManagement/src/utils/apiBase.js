// Central API base URL resolution.
//
// VITE_RMK_MESS_URL is baked in at build time (usually
// http://localhost:3002). That breaks when the page is opened from a phone
// on the same Wi-Fi via the dev server's LAN address
// (e.g. http://192.168.1.20:5173): "localhost" on the phone is the phone
// itself, so every API call (and photo URL) fails.
//
// Fix: when the configured host is a loopback alias but the page itself
// was loaded from a non-loopback host, swap in the page's hostname and
// keep the configured protocol/port. On the dev machine (page host is
// also localhost) nothing changes; in production (backend serves the SPA
// from the same origin) the configured absolute origin still wins as-is.

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function isLoopbackHost(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase());
}

export function resolveApiBaseUrl(rawValue, pageLocation) {
  const raw = String(rawValue || '').trim();
  if (!raw) {
    // No VITE_RMK_MESS_URL configured. When the page itself is served by
    // the Vite dev server (any port other than the API's 3002, e.g. a
    // phone opening http://192.168.x.x:5173), relative URLs would hit
    // the dev server, not the backend — fall back to the API port on
    // the page's own host. When served from Express itself (port 3002
    // or no explicit port) '' keeps requests on the same origin.
    const host = pageLocation?.hostname;
    if (!host) return '';
    let port = pageLocation?.port ? String(pageLocation.port) : '';
    let protocol = pageLocation?.protocol || 'http:';
    if (!port && pageLocation?.origin) {
      try {
        const origin = new URL(pageLocation.origin);
        port = origin.port;
        protocol = origin.protocol;
      } catch (_) {
        // fall through with the values above
      }
    }
    if (port && port !== '3002') {
      const safeHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
      return `${protocol}//${safeHost}:3002`;
    }
    return '';
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    // Relative base (e.g. "/api") — use verbatim without a trailing slash.
    return raw.replace(/\/+$/, '');
  }

  const pageHost = pageLocation?.hostname;
  if (pageHost && isLoopbackHost(parsed.hostname) && !isLoopbackHost(pageHost)) {
    try {
      parsed.hostname = pageHost;
    } catch (_) {
      // Keep the original URL if the hostname cannot be rewritten.
    }
  }
  return parsed.origin;
}

function currentLocation() {
  try {
    return typeof window !== 'undefined' ? window.location : undefined;
  } catch (_) {
    return undefined;
  }
}

export const API_BASE_URL = resolveApiBaseUrl(
  import.meta.env.VITE_RMK_MESS_URL,
  currentLocation()
);

// Resolve a server asset path (e.g. an event photo's relative `url`:
// "/uploads/event-photos/x.jpg") to a full URL on the API host. Absolute
// URLs are returned with any loopback host swapped for the API host's, so
// photos keep working when the page is viewed from a phone on the LAN.
export function resolveAssetUrl(pathOrUrl) {
  const value = String(pathOrUrl || '').trim();
  if (!value) return value;
  if (/^(data:|blob:)/i.test(value)) return value;

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (API_BASE_URL && isLoopbackHost(parsed.hostname)) {
        const api = new URL(API_BASE_URL);
        if (!isLoopbackHost(api.hostname)) {
          parsed.protocol = api.protocol;
          parsed.host = api.host;
        }
      }
      return parsed.toString();
    } catch (_) {
      return value;
    }
  }

  const path = value.startsWith('/') ? value : `/${value}`;
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

export default API_BASE_URL;
