import type { AppConfig } from '../config/config';
import type { Role } from './roles';

export function passwordLocked(
  config: Pick<AppConfig, 'DEMO_LOCK_PASSWORDS'>,
  roles: readonly string[],
): boolean {
  return config.DEMO_LOCK_PASSWORDS && !roles.includes('admin' satisfies Role);
}
