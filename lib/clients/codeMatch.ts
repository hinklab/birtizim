/**
 * Helper to escape PostgREST / SQL ilike wildcard characters (% and _)
 * to ensure exact case-insensitive matches without wildcard matching.
 */
export function escapeIlikePattern(value: string): string {
  return value.replace(/[\%_]/g, '\\$&')
}
