import { randomBytes, randomUUID } from 'node:crypto';

export function newUid(): string {
  return `2.25.${BigInt(`0x${randomUUID().replace(/-/g, '')}`).toString()}`;
}

export const OPAQUE_PID_PREFIX = 'MEDISCAN-';
export const newOpaqueId = (): string => randomBytes(10).toString('hex');
