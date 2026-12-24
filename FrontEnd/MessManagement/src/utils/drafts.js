import { API_BASE_URL } from './apiBase';
import { authFetchHeaders } from './auth';

const API_BASE = API_BASE_URL;

export function getCurrentUserKey() {
  return (
    localStorage.getItem('uname') ||
    localStorage.getItem('username') ||
    localStorage.getItem('user') ||
    'default_user'
  );
}

export async function getDraft(formType) {
  const user = encodeURIComponent(getCurrentUserKey());
  const res = await fetch(`${API_BASE}/drafts/${formType}?user=${user}`, {
    headers: authFetchHeaders(),
  });
  if (!res.ok) return { exists: false, payload: null, updated_at: null };
  return res.json();
}

export async function saveDraft(formType, payload) {
  const user = getCurrentUserKey();
  const res = await fetch(`${API_BASE}/drafts/${formType}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authFetchHeaders(),
    },
    body: JSON.stringify({ user, payload }),
  });
  if (!res.ok) {
    throw new Error('Failed to save draft');
  }
  return res.json();
}

export async function deleteDraft(formType) {
  const user = encodeURIComponent(getCurrentUserKey());
  const res = await fetch(`${API_BASE}/drafts/${formType}?user=${user}`, {
    method: 'DELETE',
    headers: authFetchHeaders(),
  });
  if (!res.ok) {
    throw new Error('Failed to delete draft');
  }
  return res.json();
}
