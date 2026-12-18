import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { isTokenValid, decodeTokenPayload, clearAuth } from '../utils/auth';

const makeToken = (payload) => {
  const enc = (obj) => btoa(JSON.stringify(obj)).replace(/=+$/, '');
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(payload)}.sig`;
};

const renderProtected = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route
          path="/dashboard/*"
          element={
            <ProtectedRoute>
              <div>Secret Dashboard</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );

describe('ProtectedRoute', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('redirects to /login when no token is stored', () => {
    renderProtected();
    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
  });

  it('redirects to /login and clears an expired token', () => {
    window.localStorage.setItem(
      'token',
      makeToken({ id: 1, exp: Math.floor(Date.now() / 1000) - 3600 })
    );
    renderProtected();
    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(window.localStorage.getItem('token')).toBeNull();
  });

  it('renders children when a valid unexpired token is present', () => {
    window.localStorage.setItem(
      'token',
      makeToken({ id: 1, exp: Math.floor(Date.now() / 1000) + 3600 })
    );
    renderProtected();
    expect(screen.getByText('Secret Dashboard')).toBeInTheDocument();
  });
});

describe('auth token helpers', () => {
  it('decodes payloads safely and rejects malformed tokens', () => {
    const payload = decodeTokenPayload(makeToken({ id: 5, role: 'Admin' }));
    expect(payload).toMatchObject({ id: 5, role: 'Admin' });
    expect(decodeTokenPayload('not-a-jwt')).toBeNull();
    expect(decodeTokenPayload(null)).toBeNull();
    expect(isTokenValid('garbage')).toBe(false);
    expect(isTokenValid(null)).toBe(false);
  });

  it('clearAuth removes token/role/uname from both storages', () => {
    window.localStorage.setItem('token', 't');
    window.sessionStorage.setItem('token', 't');
    window.sessionStorage.setItem('uname', 'boss');
    clearAuth();
    expect(window.localStorage.getItem('token')).toBeNull();
    expect(window.sessionStorage.getItem('token')).toBeNull();
    expect(window.sessionStorage.getItem('uname')).toBeNull();
  });
});
