const ONES = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/**
 * A whole number in words up to 999,999, sentence case: "Forty-two", or "forty-two" with `capital = false` for use
 * mid-sentence. Larger numbers fall back to digits.
 */
export function numberWords(n: number, capital = true): string {
  const w = spell(n);
  return capital ? w : w.toLowerCase();
}

function spell(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999) return n.toLocaleString("en-US");
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]!.toLowerCase()}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${spell(n % 100).toLowerCase()}` : ""}`;
  return `${spell(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${spell(n % 1000).toLowerCase()}` : ""}`;
}
