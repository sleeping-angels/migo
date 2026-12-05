import type { ReportFeedItem } from '@repo/shared';

/** True when the report's type, message, place or reporter contains `search`. */
export function matchesSearch(report: ReportFeedItem, search: string) {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [
    report.incidentType?.name,
    report.firstMessage,
    report.barangay?.name,
    report.locationText,
    report.resident?.name,
  ].some((field) => field?.toLowerCase().includes(needle));
}
