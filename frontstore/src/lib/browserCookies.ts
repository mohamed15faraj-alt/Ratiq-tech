/**
 * Storefront browser storage policy.
 *
 * Only non-sensitive preferences and cart identifiers are persisted, and only
 * in cookies — never localStorage/sessionStorage:
 *   - ratiq_theme / ratiq_lang / ratiq_currency  (UI preferences)
 *   - ratiq_cart                                  (product codes + quantities)
 *
 * The authenticated session is NEVER stored here. It lives in an HttpOnly
 * cookie set by the middleware, so JavaScript cannot read it.
 *
 * Anything that identifies a person (orders, name, email, phone, addresses,
 * saved products) is kept in React memory only and is re-fetched from ERPNext
 * when a valid session exists.
 */

const PREFERENCE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year
const CART_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export const STORAGE_COOKIE_KEYS = [
  'ratiq_theme',
  'ratiq_lang',
  'ratiq_currency',
  'ratiq_cart',
] as const;

export const CART_COOKIE = 'ratiq_cart';
export const CART_COOKIE_MAX_AGE = CART_MAX_AGE_SECONDS;

function isSecureContext(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:';
}

function cookieAttributes(maxAgeSeconds: number): string {
  const parts = ['Path=/', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (isSecureContext()) parts.push('Secure');
  return parts.join('; ');
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = encodeURIComponent(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`)
  );
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function writeCookie(
  name: string,
  value: string,
  maxAgeSeconds = PREFERENCE_MAX_AGE_SECONDS
): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${encodeURIComponent(
    value
  )}; ${cookieAttributes(maxAgeSeconds)}`;
}

export function deleteCookie(name: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; ${cookieAttributes(0)}`;
}

export function readJsonCookie<T>(name: string, fallback: T): T {
  const raw = readCookie(name);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonCookie(
  name: string,
  value: unknown,
  maxAgeSeconds = PREFERENCE_MAX_AGE_SECONDS
): void {
  writeCookie(name, JSON.stringify(value), maxAgeSeconds);
}

let legacyMigrationDone = false;

/**
 * One-time migration for browsers that still hold the old localStorage keys.
 * Preferences are copied to cookies; every `ratiq_*` localStorage entry is then
 * deleted (including old orders/profile snapshots).
 */
export function migrateLegacyLocalStorage(): void {
  if (legacyMigrationDone || typeof window === 'undefined') return;
  legacyMigrationDone = true;

  for (const key of STORAGE_COOKIE_KEYS) {
    if (readCookie(key) !== null) continue;
    try {
      const legacy = window.localStorage.getItem(key);
      if (legacy !== null) writeCookie(key, legacy);
    } catch {
      // localStorage unavailable — nothing to migrate.
    }
  }

  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('ratiq_')) legacyKeys.push(key);
    }
    for (const key of legacyKeys) window.localStorage.removeItem(key);
  } catch {
    // localStorage unavailable.
  }
}
