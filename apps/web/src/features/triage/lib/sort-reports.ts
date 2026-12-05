import { severityLevelSchema, type ReportFeedItem } from '@repo/shared';
import type { ReportSort, SortDir } from './incidents-search';

// low < moderate < high < critical, the enum's order.
const severityRank = severityLevelSchema.options;

/** Compares two optional values; a missing one goes last whatever the direction. */
function compareMissingLast<T>(
  a: T | null | undefined,
  b: T | null | undefined,
  compare: (a: T, b: T) => number,
  sign: number,
) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  return compare(a, b) * sign;
}

/** A sorted copy of `reports`; ties keep their order (the API's, newest first). */
export function sortReports(
  reports: ReportFeedItem[],
  sort: ReportSort,
  dir: SortDir,
) {
  const sign = dir === 'asc' ? 1 : -1;
  return [...reports].sort((a, b) => {
    if (sort === 'severity') {
      return compareMissingLast(
        a.severity,
        b.severity,
        (x, y) => severityRank.indexOf(x) - severityRank.indexOf(y),
        sign,
      );
    }
    if (sort === 'type') {
      return compareMissingLast(
        a.incidentType?.name,
        b.incidentType?.name,
        (x, y) => x.localeCompare(y),
        sign,
      );
    }
    return (a.createdAt.getTime() - b.createdAt.getTime()) * sign;
  });
}
