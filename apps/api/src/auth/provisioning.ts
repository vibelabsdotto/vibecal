import { AsyncLocalStorage } from 'node:async_hooks';
import type { UserRole } from '../database/schema';

/**
 * Set only while an admin creates an account (`POST /v1/admin/users`). The
 * user create hook then skips the sign-up gate and uses this role; every
 * other user creation (email sign-up, Google sign-in) is gated.
 */
export interface AdminProvisioning {
  role: UserRole;
}

const storage = new AsyncLocalStorage<AdminProvisioning>();

export function runAsAdminProvisioning<T>(
  provisioning: AdminProvisioning,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(provisioning, fn);
}

export function currentAdminProvisioning(): AdminProvisioning | undefined {
  return storage.getStore();
}
