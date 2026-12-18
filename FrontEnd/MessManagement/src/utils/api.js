import axios from 'axios';
import { getToken, clearAuth } from './auth';

// Global axios auth setup (called once from main.jsx):
// - every request carries `Authorization: Bearer <token>` when present
// - a 401 response clears the session and redirects to /login with a
//   friendly "session expired" message (except the login call itself,
//   where 401 simply means wrong credentials)

const SESSION_EXPIRED_MESSAGE = 'Your session expired. Please log in again.';
let setupDone = false;
let redirecting = false;

export function setupAxiosAuth() {
  if (setupDone) return;
  setupDone = true;

  axios.interceptors.request.use((config) => {
    const token = getToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  axios.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error?.response?.status;
      const url = String(error?.config?.url || '');
      const isLoginCall = url.includes('/login');

      if (status === 401 && !isLoginCall) {
        clearAuth();
        try {
          window.sessionStorage.setItem('authMessage', SESSION_EXPIRED_MESSAGE);
        } catch (_) {}
        if (!redirecting && !window.location.pathname.startsWith('/login')) {
          redirecting = true;
          window.location.href = '/login';
        }
      }
      return Promise.reject(error);
    }
  );
}

export default axios;
