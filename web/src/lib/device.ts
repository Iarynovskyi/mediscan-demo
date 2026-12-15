import { useSyncExternalStore } from 'react';

export const MOBILE_QUERY = '(pointer: coarse) and (max-width: 768px)';
const VIEW_KEY = 'ms-view';
const VIEW_EVENT = 'ms-view-change';

export type ViewPreference = 'full' | 'mobile';

export function isMobileDevice(): boolean {
  try {
    return window.matchMedia(MOBILE_QUERY).matches;
  } catch {
    return false;
  }
}

let memory: ViewPreference | null = null;

export function viewPreference(): ViewPreference | null {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === 'full' || v === 'mobile' ? v : null;
  } catch {
    return memory;
  }
}

export function setViewPreference(v: ViewPreference): void {
  memory = v;
  try {
    window.localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* приватний режим: вибір діє до перезавантаження */
  }
  window.dispatchEvent(new Event(VIEW_EVENT));
}

export function mobileMode(): boolean {
  return isMobileDevice() && viewPreference() !== 'full';
}

export function mobileUrl(origin: string = window.location.origin): string {
  return new URL('/m', origin).toString();
}

function subscribe(cb: () => void) {
  let mq: MediaQueryList | null = null;
  try {
    mq = window.matchMedia(MOBILE_QUERY);
    mq.addEventListener?.('change', cb);
  } catch {
    mq = null;
  }
  window.addEventListener(VIEW_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    mq?.removeEventListener?.('change', cb);
    window.removeEventListener(VIEW_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useDevice(): { mobileDevice: boolean; mobile: boolean } {
  const mobileDevice = useSyncExternalStore(subscribe, isMobileDevice, () => false);
  const mobile = useSyncExternalStore(subscribe, mobileMode, () => false);
  return { mobileDevice, mobile };
}
