/** First letter of a name, upper-cased (Unicode aware: Hebrew, emoji-safe). */
function firstLetter(s: string | null | undefined): string {
  const trimmed = (s ?? "").trim();
  if (!trimmed) return "";
  const [ch] = Array.from(trimmed);
  return ch.toLocaleUpperCase();
}

/**
 * Initials for the "you are here" bubble: "JD" from first + last name, one
 * letter with only a first name, else taken from a display name's first two
 * words. Empty string when nothing is known (guest).
 */
export function initialsFor(
  first?: string | null,
  last?: string | null,
  displayName?: string | null,
): string {
  const f = firstLetter(first);
  if (f) return f + firstLetter(last);
  const l = firstLetter(last);
  if (l) return l;
  const words = (displayName ?? "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(firstLetter).join("");
}
