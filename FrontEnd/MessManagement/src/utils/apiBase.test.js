import { describe, it, expect } from 'vitest';
import { resolveApiBaseUrl, resolveAssetUrl } from './apiBase';

describe('resolveApiBaseUrl (LAN/phone access)', () => {
  it('keeps localhost when the page itself is on localhost', () => {
    expect(
      resolveApiBaseUrl('http://localhost:3002', { hostname: 'localhost' })
    ).toBe('http://localhost:3002');
    expect(
      resolveApiBaseUrl('http://127.0.0.1:3002', { hostname: '127.0.0.1' })
    ).toBe('http://127.0.0.1:3002');
  });

  it('swaps a loopback API host for the page LAN host (phone on same Wi-Fi)', () => {
    expect(
      resolveApiBaseUrl('http://localhost:3002', { hostname: '192.168.1.20' })
    ).toBe('http://192.168.1.20:3002');
    expect(
      resolveApiBaseUrl(' http://localhost:3002/ ', { hostname: '10.0.0.5' })
    ).toBe('http://10.0.0.5:3002');
  });

  it('leaves an explicit non-loopback API host untouched', () => {
    expect(
      resolveApiBaseUrl('http://192.168.1.99:3002', { hostname: '192.168.1.20' })
    ).toBe('http://192.168.1.99:3002');
    expect(
      resolveApiBaseUrl('https://mess.example.com', { hostname: '192.168.1.20' })
    ).toBe('https://mess.example.com');
  });

  it('handles empty and relative values', () => {
    expect(resolveApiBaseUrl('', { hostname: 'localhost' })).toBe('');
    expect(resolveApiBaseUrl(undefined, { hostname: 'localhost' })).toBe('');
    expect(resolveApiBaseUrl('/api/', { hostname: 'localhost' })).toBe('/api');
  });

  it('missing env on a dev-server page (phone via :5173) falls back to :3002 on the page host', () => {
    expect(
      resolveApiBaseUrl('', { protocol: 'http:', hostname: '192.168.1.20', port: '5173' })
    ).toBe('http://192.168.1.20:3002');
    expect(
      resolveApiBaseUrl(undefined, { protocol: 'http:', hostname: 'localhost', port: '5173' })
    ).toBe('http://localhost:3002');
  });

  it('missing env on the Express origin itself stays relative', () => {
    expect(
      resolveApiBaseUrl('', { protocol: 'http:', hostname: '192.168.1.20', port: '3002' })
    ).toBe('');
    expect(
      resolveApiBaseUrl('', { protocol: 'https:', hostname: 'mess.example.com', port: '' })
    ).toBe('');
    expect(resolveApiBaseUrl('', undefined)).toBe('');
  });

  it('falls back to the raw value without a location', () => {
    expect(resolveApiBaseUrl('http://localhost:3002', undefined)).toBe('http://localhost:3002');
  });
});

describe('resolveAssetUrl (event photos)', () => {
  it('prefixes relative photo paths with the API base', () => {
    // In tests VITE_RMK_MESS_URL is unset, so API_BASE_URL is '' and the
    // path stays root-relative; with an env base it becomes absolute.
    const result = resolveAssetUrl('/uploads/event-photos/1_x.jpg');
    expect(result.endsWith('/uploads/event-photos/1_x.jpg')).toBe(true);
  });

  it('passes through data/blob URLs and empty values', () => {
    expect(resolveAssetUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(resolveAssetUrl('')).toBe('');
    expect(resolveAssetUrl(null)).toBe('');
  });
});
