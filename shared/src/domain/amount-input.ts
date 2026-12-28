/**
 * Prices as people type them ("35,000", "1 250.50") to integer minor units and back, without ever
 * passing through floating point. Every listing currency has two decimals.
 */
const PLAIN = /^\d{1,12}(\.\d{1,2})?$/;
/** Commas or spaces, but only in front of groups of three digits. */
const GROUPED = /^\d{1,3}([,\s]\d{3}){1,3}(\.\d{1,2})?$/;

/**
 * Minor units, or null when the text is not a plain, non-negative amount with at most two decimals.
 * "12,50" is refused rather than guessed: it means twelve and a half to some people, and reading it
 * as 1,250 would be wrong by a factor of a hundred.
 */
export function parseAmount(text: string): number | null {
  const typed = text.trim();
  if (!PLAIN.test(typed) && !GROUPED.test(typed)) return null;
  const [whole, decimals = ''] = typed.replace(/[\s,]/g, '').split('.') as [string, string?];
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
}

/** 3_500_000 → "35000", 125_050 → "1250.50": what a price field shows for editing. */
export function amountToInput(minor: number): string {
  const whole = Math.floor(minor / 100);
  const rest = minor % 100;
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, '0')}`;
}
