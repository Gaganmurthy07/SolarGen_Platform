const SESSION_STORAGE_KEY = 'solargen_otp_session_token';
let inMemoryOtpSessionToken: string | null = null;

export function getOtpSessionToken(): string | null {
  if (inMemoryOtpSessionToken) return inMemoryOtpSessionToken;
  try {
    const stored = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (stored) {
      inMemoryOtpSessionToken = stored;
      return stored;
    }
  } catch {
    // Ignore storage access errors in strict sandboxed contexts
  }
  return null;
}

export function setOtpSessionToken(token: string | null | undefined): void {
  const clean = typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
  inMemoryOtpSessionToken = clean;
  try {
    if (clean) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // In-memory token still works for the active tab session
  }
}

export function clearOtpSessionToken(): void {
  setOtpSessionToken(null);
}

export function getOtpAuthHeaders(): Record<string, string> {
  const token = getOtpSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
