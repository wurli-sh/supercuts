/** Joins class names, skipping falsy parts (wotta's helper; no class merging). */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
