/** Lowercase letters and digits only: "Apple Card" and "APPLE-CARD" compare equal. */
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The last four digits of every run of four or more: "Visa ••1658" → ["1658"]. */
const lastFours = (s: string) => (s.match(/\d{4,}/g) ?? []).map((run) => run.slice(-4));

/**
 * Which of the user's own accounts a statement's card label means, or null.
 * Users name cards their own way, so an exact name rarely matches; the card's
 * last four digits do, when the user's name carries them ("Chase Freedom 1658"
 * for "Visa ••1658"). Only an unambiguous match counts.
 */
export function matchAccount(raw: string | null | undefined, accounts: readonly string[]): string | null {
  const label = raw?.trim();
  if (!label) return null;

  const exact = accounts.find((a) => a.toLowerCase() === label.toLowerCase())
    ?? accounts.find((a) => squash(a) === squash(label));
  if (exact) return exact;

  // Last run first: "4147 2000 1234 1658" ends in the digits that identify the card.
  for (const four of lastFours(label).reverse()) {
    const hits = accounts.filter((a) => lastFours(a).includes(four));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  return null;
}
