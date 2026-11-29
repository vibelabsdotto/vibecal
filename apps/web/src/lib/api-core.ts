import type { ApiErrorCode } from "./types";

/** Error with the contract §7 body: `{ error, message, details? }`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** JSON body, serialized automatically. */
  body?: unknown;
  /** Query string values; undefined and null are skipped. */
  query?: Record<string, string | number | boolean | null | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

/** Shared fetch for browser and server: `${base}/api${path}`, JSON in, JSON out. */
export async function apiRequest<T>(base: string, path: string, options: ApiRequestOptions = {}): Promise<T> {
  const url = new URL(`${base}/api${path}`, base || "http://placeholder.invalid");
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(base ? url.toString() : `${url.pathname}${url.search}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "network_error", "API not reachable");
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data: unknown = text ? safeJson(text) : undefined;
  if (!response.ok) {
    const body = (data ?? {}) as { error?: unknown; message?: unknown; details?: unknown };
    const code = typeof body.error === "string" ? (body.error as ApiErrorCode) : "internal_error";
    const message = typeof body.message === "string" ? body.message : `HTTP ${response.status}`;
    throw new ApiError(response.status, code, message, body.details);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
