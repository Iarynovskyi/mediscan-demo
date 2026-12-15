import type { Role } from '../auth/roles';

export const DEMO_USERS: {
  login: string;
  roles: Role[];
  env: 'DEMO_DOCTOR_PASSWORD' | 'DEMO_LAB_PASSWORD' | 'DEMO_ADMIN_PASSWORD';
}[] = [
  { login: 'doctor', roles: ['doctor'], env: 'DEMO_DOCTOR_PASSWORD' },
  { login: 'lab', roles: ['technician'], env: 'DEMO_LAB_PASSWORD' },
  { login: 'admin', roles: ['admin'], env: 'DEMO_ADMIN_PASSWORD' },
];
