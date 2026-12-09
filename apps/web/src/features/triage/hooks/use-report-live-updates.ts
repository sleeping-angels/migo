import { REPORT_EVENTS, type ReportEventPayload } from '@repo/shared';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { authQueries } from '@/features/auth';
import { useRealtimeEvent, useRealtimeReconnect } from '@/features/realtime';
import { playSound } from '@/lib/sound';
import { reportQueries } from '../queries';

type Severity = ReportEventPayload['severity'];

type CachedReport = { id?: string; severity?: Severity } | null | undefined;

/** The severity of report `id` in any cached report query; undefined if none has it. */
function cachedSeverity(queryClient: QueryClient, id: string) {
  const cached = queryClient.getQueriesData<
    CachedReport[] | { items?: CachedReport[] } | CachedReport
  >({ queryKey: reportQueries.all() });
  for (const [, data] of cached) {
    // Lists, pages of a list, or one report.
    const reports = Array.isArray(data)
      ? data
      : data && 'items' in data
        ? (data.items ?? [])
        : [data as CachedReport];
    const report = reports.find((item) => item?.id === id);
    if (report?.severity !== undefined) return report.severity;
  }
  return undefined;
}

/**
 * Refetches every report query when a report is created or updated, and after
 * the realtime connection recovers, since events sent while down are lost.
 *
 * Sounds an alert too, so responders notice reports off the feed (FR42): a
 * chime for a new report, and a more urgent one when a pending report turns
 * critical, or the chime if they switched that one off. A resident message
 * on a report already taken up chimes too. Chat reports usually
 * get their severity after they're created, so updates are checked as well as
 * new reports. A report the responder logged themselves stays quiet.
 */
export function useReportLiveUpdates() {
  const queryClient = useQueryClient();
  // Each report's severity as last seen, to tell when it turns critical.
  const lastSeverity = useRef(new Map<string, Severity>());
  // Reports that turned critical while the alert was off, to alert once it's on.
  const unalerted = useRef(new Set<string>());
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: reportQueries.all() });

  /**
   * Plays the critical alert if `report` just turned critical, or did while
   * the alert was off; true if it played. `before` is its severity before
   * this event, undefined if unknown, so a report already critical when the
   * page loaded stays quiet.
   */
  const alertIfCritical = (
    report: ReportEventPayload,
    before: Severity | undefined,
  ) => {
    lastSeverity.current.set(report.id, report.severity);
    if (report.severity !== 'critical' || report.status !== 'pending') {
      unalerted.current.delete(report.id);
      return false;
    }
    const turned = before !== undefined && before !== 'critical';
    if (!turned && !unalerted.current.has(report.id)) return false;
    const played = playSound('criticalReport');
    if (played) unalerted.current.delete(report.id);
    else unalerted.current.add(report.id);
    return played;
  };

  const loggedByMe = (report: ReportEventPayload) => {
    const session = queryClient.getQueryData(authQueries.session().queryKey);
    return !!report.creator && report.creator.id === session?.user.id;
  };

  useRealtimeEvent<ReportEventPayload>(REPORT_EVENTS.created, (report) => {
    refresh();
    if (loggedByMe(report)) {
      lastSeverity.current.set(report.id, report.severity);
      return;
    }
    // The chime stands in for a critical alert switched off.
    if (!alertIfCritical(report, null) && playSound('newReport')) {
      unalerted.current.delete(report.id);
    }
  });
  useRealtimeEvent<ReportEventPayload>(REPORT_EVENTS.updated, (report) => {
    const before = lastSeverity.current.has(report.id)
      ? lastSeverity.current.get(report.id)
      : cachedSeverity(queryClient, report.id);
    refresh();
    alertIfCritical(report, before);
  });
  // A resident wrote about a report a responder already took up: often
  // news ("lumala na"), so it chimes like a new report.
  useRealtimeEvent<ReportEventPayload>(REPORT_EVENTS.message, () => {
    refresh();
    playSound('newReport');
  });
  useRealtimeReconnect(refresh);
}
