/** Liveness of the web container (Docker healthcheck); does not call the API. */
export const dynamic = "force-static";

export function GET() {
  return Response.json({ ok: true });
}
