/**
 * An `ilike` pattern matching text that contains `search` as typed: `%`, `_`
 * and `\` are escaped, so they match themselves instead of acting as
 * wildcards. Postgres escapes with `\` by default.
 */
export function containsPattern(search: string) {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}
