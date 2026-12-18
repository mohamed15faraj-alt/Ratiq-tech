import type { AuthUser, SavedAddress } from '../types/store';

/**
 * Storefront auth client.
 *
 * The signed-in session lives in an HttpOnly cookie set by the middleware.
 * The browser never receives or stores a session token/refresh token in
 * JavaScript, localStorage, sessionStorage or a readable cookie.
 */
export interface AuthSessionResponse {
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

const JSON_HEADERS: HeadersInit = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
};

export async function registerAccount(
  payload: RegisterPayload
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/store/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function loginAccount(
  payload: LoginPayload
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/store/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function requestPasswordReset(
  identifier: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/store/auth/forgot-password', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ identifier }),
  });
  return parseJsonResponse<{ ok: boolean; message: string }>(res);
}

export async function confirmPasswordReset(
  payload: ResetPasswordPayload
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/store/auth/reset-password', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ ok: boolean; message: string }>(res);
}

export async function fetchGoogleAuthConfig(): Promise<GoogleAuthConfig> {
  try {
    const res = await fetch('/api/store/auth/google-config', {
      credentials: 'include',
    });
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
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ credential }),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function fetchCurrentSession(): Promise<{ user: AuthUser }> {
  const res = await fetch('/api/store/auth/me', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  return parseJsonResponse<{ user: AuthUser }>(res);
}

export async function logoutSession(): Promise<void> {
  try {
    await fetch('/api/store/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
  } catch {
    // Ignore network errors on logout; client clears in-memory state regardless.
  }
}

// ---------------------------------------------------------------------------
// ERPNext-backed customer profile & address book
// ---------------------------------------------------------------------------
export interface RemoteCustomerProfile {
  fullName: string;
  email: string;
  phone: string;
  addresses: SavedAddress[];
}

export type AddressPayload = Omit<SavedAddress, 'id'>;

export async function fetchCustomerProfile(): Promise<{
  profile: RemoteCustomerProfile;
  ordersCount: number;
}> {
  const res = await fetch('/api/store/customer', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  return parseJsonResponse(res);
}

export async function saveCustomerProfile(
  patch: Partial<Pick<RemoteCustomerProfile, 'fullName' | 'phone'>>
): Promise<{ user: AuthUser }> {
  const res = await fetch('/api/store/customer/profile', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(patch),
  });
  return parseJsonResponse(res);
}

export async function createCustomerAddress(
  address: AddressPayload
): Promise<{ address: SavedAddress }> {
  const res = await fetch('/api/store/customer/addresses', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(address),
  });
  return parseJsonResponse(res);
}

export async function updateCustomerAddress(
  id: string,
  address: AddressPayload
): Promise<{ address: SavedAddress }> {
  const res = await fetch(
    `/api/store/customer/addresses/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: JSON_HEADERS,
      body: JSON.stringify(address),
    }
  );
  return parseJsonResponse(res);
}

export async function deleteCustomerAddress(
  id: string
): Promise<{ deleted: boolean }> {
  const res = await fetch(
    `/api/store/customer/addresses/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }
  );
  return parseJsonResponse(res);
}

export async function setDefaultCustomerAddress(
  id: string
): Promise<{ address: SavedAddress }> {
  const res = await fetch(
    `/api/store/customer/addresses/${encodeURIComponent(id)}/default`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }
  );
  return parseJsonResponse(res);
}
