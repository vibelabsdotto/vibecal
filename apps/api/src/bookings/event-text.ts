const URL_LIKE =
  /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*|\S+@\S+|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.[a-z]{2,}\b(?:[/?#]\S*)?/giu;
const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;
const FALLBACK_NAME = 'Guest';

/**
 * The attendee name as it may appear in the Google event title and
 * attendee display name, which Google mails from the host's account: no
 * line breaks or control characters, no URLs, e-mail addresses or domains.
 */
export function eventAttendeeName(name: string): string {
  const cleaned = name
    .replace(CONTROL, ' ')
    .replace(URL_LIKE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
    .trim();
  return cleaned || FALLBACK_NAME;
}

/**
 * Fixed Google event description: the invitee's free-text notes stay in
 * VibeCal (host dashboard) and never reach the invitation mail.
 */
export function eventDescription(manageUrl: string): string {
  return `Booked with VibeCal.\n\nManage booking: ${manageUrl}`;
}
