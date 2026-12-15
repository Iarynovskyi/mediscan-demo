export const PHONE_MAX_SIDE = 768;
export const PHONE_PATHS = ['/login', '/change-password', '/m'] as const;

export function isPhone(): boolean {
  const s = window.screen;
  if (!s?.width || !s?.height) return false;
  return Math.min(s.width, s.height) < PHONE_MAX_SIDE;
}

export function phoneAllows(path: string): boolean {
  return PHONE_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

export function mobileUrl(origin: string = window.location.origin): string {
  return new URL('/m', origin).toString();
}
