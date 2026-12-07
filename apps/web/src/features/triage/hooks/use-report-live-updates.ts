import { REPORT_EVENTS } from '@repo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRealtimeEvent, useRealtimeReconnect } from '@/features/realtime';
import { playNewReportSound } from '../lib/play-new-report-sound';
import { reportQueries } from '../queries';

/**
 * Refetches every report query when a report is created or updated, and after
 * the realtime connection recovers, since events sent while down are lost.
 * A new report also plays a chime, so responders notice it off the feed (FR42).
 */
export function useReportLiveUpdates() {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: reportQueries.all() });
  useRealtimeEvent(REPORT_EVENTS.created, () => {
    refresh();
    playNewReportSound();
  });
  useRealtimeEvent(REPORT_EVENTS.updated, refresh);
  useRealtimeReconnect(refresh);
}
