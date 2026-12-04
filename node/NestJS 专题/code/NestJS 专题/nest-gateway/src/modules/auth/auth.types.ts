export type Role = 'admin' | 'user';

export interface AuthUser {
  userId: string;
  deviceId: string;
  role: Role;
}
