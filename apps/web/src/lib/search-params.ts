/*
 * Readers for URL search params in `validateSearch`. Each keeps a known value
 * and returns undefined for anything else, so a bad link falls back to the
 * default instead of failing.
 */

/** One value or a list, as the known values it holds, each once; undefined when none is known. */
export function list<T extends string>(
  value: unknown,
  known: (item: string) => item is T,
): T[] | undefined {
  const items = (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === 'string')
    .filter(known);
  const unique = [...new Set(items)];
  return unique.length ? unique : undefined;
}

/** A guard for `list` that keeps one of `options`. */
export const oneOf =
  <T extends string>(options: readonly T[]) =>
  (item: string): item is T =>
    (options as readonly string[]).includes(item);

/** A guard for `list` that keeps any text that isn't blank. */
export const nonEmpty = (item: string): item is string => item.trim() !== '';

/** The value when it is one of `options`. */
export const pick = <T extends string>(options: readonly T[], value: unknown) =>
  options.find((option) => option === value);

/** Trimmed text, or undefined when blank. */
export function text(value: unknown) {
  // The router reads `?search=112` as a number, so numbers count as text.
  const trimmed = typeof value === 'number' ? String(value) : value;
  return typeof trimmed === 'string' && trimmed.trim()
    ? trimmed.trim()
    : undefined;
}

/** A page past the first; the first is left out of the URL. */
export function laterPage(value: unknown) {
  return Number.isInteger(value) && (value as number) > 1
    ? (value as number)
    : undefined;
}
