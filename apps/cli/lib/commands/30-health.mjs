import { health } from "../client.mjs";
import { describeSelection } from "../config.mjs";
import { ApiError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";

async function probe(fn) {
  try {
    return { ok: true, status: 200, data: await fn() };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, status: error.status, error: error.code, message: error.message };
  }
}

export default [
  defineCommand({
    name: "health",
    summary: "Check that the instance and its database are up (no token needed)",
    example: "vibecal health --instance https://cal.example.com",
    async run(ctx) {
      const url = ctx.instanceUrl();
      const data = await health(url);
      ctx.print(data, `${url}: ${data?.ok && data?.db ? "healthy" : "unhealthy"}`);
      if (!(data?.ok && data?.db)) process.exitCode = 1;
    },
  }),
  defineCommand({
    name: "doctor",
    summary: "Diagnose selection, token source, health, authentication and Google connection",
    example: "vibecal doctor --json",
    async run(ctx) {
      const selection = ctx.selection();
      const info = describeSelection(selection);
      const report = { ok: false, selection: info, health: null, auth: null, google: null };
      if (selection.url) {
        const h = await probe(() => health(selection.url));
        report.health = { ok: h.ok && h.data?.db === true, status: h.status, ...(h.error ? { error: h.error } : {}) };
        if (selection.token) {
          const a = await probe(() => ctx.client().get("/me"));
          report.auth = { ok: a.ok, status: a.status, ...(a.ok ? { user: { email: a.data.email, username: a.data.username } } : { error: a.error }) };
          if (a.ok) {
            const g = await probe(() => ctx.client().get("/google"));
            report.google = g.ok ? { ok: true, connected: g.data.connected === true, status: g.data.status ?? null } : { ok: false, status: g.status, error: g.error };
          }
        } else {
          report.auth = { ok: false, error: "no_token" };
        }
      }
      report.ok = Boolean(report.health?.ok && report.auth?.ok);
      if (!report.ok) process.exitCode = 1;
      const mark = (ok) => (ok ? "ok  " : "FAIL");
      const lines = [
        `${mark(Boolean(selection.url))} instance   ${info.url ?? "none selected"} (${info.source}${info.context ? `, context ${info.context.name}/${info.context.scope}` : ""})`,
        `${mark(Boolean(selection.token))} token      ${info.tokenSource}`,
        `${mark(Boolean(report.health?.ok))} health     ${report.health ? `HTTP ${report.health.status}${report.health.error ? ` ${report.health.error}` : ""}` : "skipped"}`,
        `${mark(Boolean(report.auth?.ok))} auth       ${report.auth?.ok ? `${report.auth.user.email} (@${report.auth.user.username})` : (report.auth?.error ?? "skipped")}`,
        `${report.google?.ok ? (report.google.connected ? "ok  " : "warn") : "warn"} google     ${report.google ? (report.google.ok ? (report.google.connected ? `connected (${report.google.status})` : "not connected") : `unavailable (${report.google.error})`) : "skipped"}`,
      ];
      ctx.print(report, lines);
    },
  }),
];
