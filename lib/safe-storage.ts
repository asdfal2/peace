// localStorage is unreliable inside v0's cross-site preview iframe (some
// browsers block or partition third-party storage). These helpers never throw
// so the UI keeps working even when storage is unavailable.

export function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // ignore — storage blocked
  }
}

export function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
}
