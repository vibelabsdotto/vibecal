import { cookies, headers } from "next/headers";
import { cache } from "react";
import { ApiError, apiRequest, type ApiRequestOptions } from "./api-core";
import { apiUrl } from "./env";
import type { User } from "./types";

export { ApiError } from "./api-core";

/**
 * Server-side API client for server components and route handlers. Calls the
 * API directly (`API_URL`) and forwards the session cookie, the visitor IP
 * (rate limits are per IP) and Accept-Language.
 */
export async function serverApi<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const [jar, incoming] = await Promise.all([cookies(), headers()]);
  const forwarded: Record<string, string> = {};
  const cookie = jar.toString();
  if (cookie) forwarded.cookie = cookie;
  const ip = incoming.get("x-forwarded-for") ?? incoming.get("x-real-ip");
  if (ip) forwarded["x-forwarded-for"] = ip;
  const language = incoming.get("accept-language");
  if (language) forwarded["accept-language"] = language;
  return apiRequest<T>(apiUrl(), path, { ...options, headers: { ...forwarded, ...options.headers } });
}

/** The signed-in user (`GET /v1/me`) or null. Deduplicated per request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  try {
    return await serverApi<User>("/v1/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});
