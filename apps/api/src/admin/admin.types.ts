import type { UserRole } from '../database/schema';

/** `AdminUser` shape of contract §7. */
export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  createdAt: string;
  hasPassword: boolean;
  googleSignInLinked: boolean;
  calendarConnected: boolean;
  upcomingBookings: number;
}
