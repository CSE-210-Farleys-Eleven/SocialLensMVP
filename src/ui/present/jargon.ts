/**
 * The no-jargon check (US-14.3), shared by every page's tests. A first-time user should never meet
 * a raw technical identifier as plain text; technical detail belongs in `code` fields, shown second.
 *
 * NSIDs and hostnames look alike (both are dotted names), so NSIDs are recognised by their
 * reversed-domain start (app., com., fyi., …). Handles and hosts such as `alex.fixture.test` pass.
 */

/** Keys whose values are technical detail or identifiers, not plain text. */
const TECHNICAL_KEYS = new Set(['code', 'href', 'id', 'did']);

const JARGON: readonly RegExp[] = [
  /\b(app|com|org|net|io|fyi|site|chat|tools|blue|dev|social)\.[a-z0-9-]+\.[a-z0-9-]+/i, // an NSID
  /\bdid:(plc|web):/i, // a DID
  /\bPDS\b/, // the acronym, rather than "hosting server"
  /\bNSID\b/,
  /\bAppView\b/i,
];

/** Every plain-text string in a view model, skipping technical fields. */
export function plainTexts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(plainTexts);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, v]) => (TECHNICAL_KEYS.has(key) ? [] : plainTexts(v)));
  }
  return [];
}

/** The texts that contain jargon. */
export function findJargon(texts: readonly string[]): string[] {
  return texts.filter((t) => JARGON.some((re) => re.test(t)));
}
