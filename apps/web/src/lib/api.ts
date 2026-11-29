"use client";

import { apiRequest, type ApiRequestOptions } from "./api-core";

export { ApiError } from "./api-core";
export type { ApiRequestOptions } from "./api-core";

/**
 * Browser API client. Same-origin: `api("/v1/me")` fetches `/api/v1/me`
 * through the Next.js rewrite, the session cookie travels automatically.
 */
export function api<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  return apiRequest<T>("", path, options);
}
