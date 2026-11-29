/** `User` shape of contract §7. */
export interface UserDto {
  id: string;
  name: string;
  email: string;
  username: string;
  role: 'admin' | 'user';
  timeZone: string;
  locale: 'de' | 'en';
  timeFormat: 12 | 24;
  weekStart: 0 | 1;
  googleConnected: boolean;
}

/** `SignInMethods` shape of contract §7. */
export interface SignInMethodsDto {
  password: boolean;
  google: { available: boolean; linked: boolean; email: string | null };
}
