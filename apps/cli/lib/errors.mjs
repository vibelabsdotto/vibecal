/** Wrong invocation (unknown command or flag, missing argument). Exit code 2. */
export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

/** API or connection failure. `status` 0 = no response. Exit code 1. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = "error", body = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/** Generic failure of a local operation (config, stdin). Exit code 1. */
export class CliError extends Error {
  constructor(message, code = "error") {
    super(message);
    this.name = "CliError";
    this.code = code;
  }
}

const TOKEN = /\bvcal_[0-9a-f]{8,}/g;

/** Never print API tokens, not even partially. */
export function redact(text) {
  return String(text).replace(TOKEN, "vcal_[redacted]");
}
