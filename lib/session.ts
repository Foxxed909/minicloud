export const idleLimit = 15 * 60 * 1000;
export const sessionKey = 'minicloud-cloud-v2';
const deadlineKey = sessionKey + '-until';
let fallback = 0;

export function remaining() {
  try {
    return Number(window.localStorage.getItem(deadlineKey)) - Date.now();
  } catch {
    return fallback - Date.now();
  }
}

export function touch() {
  fallback = Date.now() + idleLimit;
  try {
    window.localStorage.setItem(deadlineKey, String(fallback));
  } catch {}
}

export function expire() {
  fallback = 0;
  try {
    window.localStorage.removeItem(deadlineKey);
  } catch {}
}

export function forget() {
  expire();
  try {
    window.localStorage.removeItem(sessionKey);
  } catch {}
}
