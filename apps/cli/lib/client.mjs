import { ApiError, UsageError, redact } from "./errors.mjs";
import { TOKEN_PATTERN } from "./config.mjs";

const TIMEOUT_MS = 15_000;

/**
 * Raw request against the instance (web origin): `${url}${path}`. No redirects
 * are followed, so a token is never forwarded to another host.
 */
export async function request(url, path, { method = "GET", query, body, token } = {}) {
  const target = new URL(path, url);
  if (target.origin !== url) throw new UsageError("Request must stay on the selected instance.");
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") target.searchParams.set(key, String(value));
  }
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) {
    if (!TOKEN_PATTERN.test(token)) throw new UsageError("Token must be vcal_ followed by 48 hex characters.");
    headers.Authorization = `Bearer ${token}`;
  }
  let response;
  try {
    response = await fetch(target, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error?.name === "TimeoutError" ? "timed out" : "connection failed";
    throw new ApiError(`Cannot reach ${url}: ${reason}`, { status: 0, code: "connection_error" });
  }
  if (response.status >= 300 && response.status < 400) {
    throw new ApiError(`Instance answered with a redirect (${response.status}). Use the final URL.`, { status: response.status, code: "redirect_refused" });
  }
  if (response.status === 204) return null;
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new ApiError(`Instance returned non-JSON (HTTP ${response.status}). Is ${url} a VibeCal web origin?`, { status: response.status, code: "invalid_response" });
    }
  }
  if (!response.ok) {
    const code = typeof data?.error === "string" ? data.error : `http_${response.status}`;
    const message = typeof data?.message === "string" ? data.message : `HTTP ${response.status}`;
    throw new ApiError(redact(message), { status: response.status, code, body: data });
  }
  return data;
}

/** REST client bound to `${url}/api/v1` and a token. */
export function createClient(url, token) {
  const call = (method, path, options = {}) => request(url, `/api/v1${path}`, { ...options, method, token });
  return {
    url,
    get: (path, query) => call("GET", path, { query }),
    post: (path, body) => call("POST", path, { body }),
    put: (path, body) => call("PUT", path, { body }),
    patch: (path, body) => call("PATCH", path, { body }),
    delete: (path) => call("DELETE", path),
  };
}

/** `GET /api/health`; `{ ok: true, db: true }` when healthy. */
export async function health(url) {
  return request(url, "/api/health");
}
