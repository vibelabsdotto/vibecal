import { redact } from "./errors.mjs";

function write(ctx, data, human, filter) {
  if (ctx.json || human === undefined) {
    process.stdout.write(filter(JSON.stringify(data, null, 2)) + "\n");
    return;
  }
  const text = Array.isArray(human) ? human.join("\n") : String(human);
  process.stdout.write(filter(text) + (text.endsWith("\n") ? "" : "\n"));
}

/** Prints `data` as JSON with --json, else `human` (string or lines). Tokens are redacted. */
export function print(ctx, data, human) {
  write(ctx, data, human, redact);
}

/** Like `print` but keeps tokens: only for the one-time output of a newly created token. */
export function printSecret(ctx, data, human) {
  write(ctx, data, human, String);
}

/**
 * Plain text table. `columns` = [{ key, label, format? }]; cells are strings.
 * Returns the rendered text (use with `print`).
 */
export function table(rows, columns) {
  if (rows.length === 0) return "(none)";
  const cells = rows.map((row) => columns.map((col) => {
    const value = col.format ? col.format(row[col.key], row) : row[col.key];
    return value === null || value === undefined ? "" : String(value);
  }));
  const widths = columns.map((col, i) => Math.max(col.label.length, ...cells.map((r) => r[i].length)));
  const line = (values) => values.map((v, i) => (i === values.length - 1 ? v : v.padEnd(widths[i]))).join("  ").trimEnd();
  return [line(columns.map((c) => c.label)), ...cells.map(line)].join("\n");
}

/** `key: value` lines, keys padded. */
export function keyValues(pairs) {
  const width = Math.max(...pairs.map(([k]) => k.length));
  return pairs.map(([k, v]) => `${`${k}:`.padEnd(width + 1)} ${v ?? ""}`).join("\n");
}
