/**
 * Headers that carry the visitor IP from a server component to the API, by
 * the same rule as the API (contract §10 `CLIENT_IP_HEADER`): with the
 * header configured, only its value is forwarded; without it, the incoming
 * `X-Forwarded-For` chain is forwarded unchanged, exactly as the /api
 * rewrite passes it on.
 */
export function clientIpHeaders(
  incoming: Pick<Headers, "get">,
  configured: string | undefined = process.env.CLIENT_IP_HEADER,
): Record<string, string> {
  const header = configured?.trim().toLowerCase();
  const name = header || "x-forwarded-for";
  const value = incoming.get(name);
  return value ? { [name]: value } : {};
}
