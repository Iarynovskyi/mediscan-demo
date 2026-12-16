import { useCallback, useState } from 'react';

const KEY = 'ms-nav-collapsed';
export const NAV_WIDE_MIN = 1200;

export function navCollapsedDefault(): boolean {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {
    /* сховище недоступне: за шириною вікна */
  }
  return window.innerWidth < NAV_WIDE_MIN;
}

export function useNavCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(navCollapsedDefault);
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(KEY, c ? '0' : '1');
      } catch {
        /* вибір діє до перезавантаження */
      }
      return !c;
    });
  }, []);
  return [collapsed, toggle];
}
