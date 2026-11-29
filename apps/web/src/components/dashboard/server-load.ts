import { notFound } from "next/navigation";
import { ApiError, serverApi } from "@/lib/server-api";

export type Loaded<T> = { ok: true; data: T } | { ok: false };

/**
 * Initial data for a dashboard page. Failures return `{ ok: false }` so the
 * page can show a retry state; with `notFoundPage` a 404 renders the 404 page
 * (detail pages of foreign or deleted records).
 */
export async function loadOrFail<T>(path: string, options: { notFoundPage?: boolean } = {}): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await serverApi<T>(path) };
  } catch (error) {
    if (options.notFoundPage && error instanceof ApiError && error.status === 404) notFound();
    return { ok: false };
  }
}
