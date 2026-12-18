import type { AuthUser } from '../types/store';

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface ResetPasswordPayload {
  identifier: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}

export interface GoogleAuthConfig {
  configured: boolean;
  clientId: string | null;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function registerAccount(
  payload: RegisterPayload
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/store/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function loginAccount(
  payload: LoginPayload
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/store/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function requestPasswordReset(
  identifier: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/store/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier }),
  });
  return parseJsonResponse<{ ok: boolean; message: string }>(res);
}

export async function confirmPasswordReset(
  payload: ResetPasswordPayload
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/store/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ ok: boolean; message: string }>(res);
}

export async function fetchGoogleAuthConfig(): Promise<GoogleAuthConfig> {
  try {
    const res = await fetch('/api/store/auth/google-config');
    if (!res.ok) return { configured: false, clientId: null };
    return (await res.json()) as GoogleAuthConfig;
  } catch {
    return { configured: false, clientId: null };
  }
}

export async function loginWithGoogleCredential(
  credential: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/store/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function fetchCurrentSession(
  token: string
): Promise<{ user: AuthUser }> {
  const res = await fetch('/api/store/auth/me', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonResponse<{ user: AuthUser }>(res);
}

export async function logoutSession(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/store/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Ignore network errors on logout; client clears in-memory session regardless
  }
}
