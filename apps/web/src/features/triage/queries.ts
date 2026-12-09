import {
  attentionQueueSchema,
  reportDetailSchema,
  reportFeedItemSchema,
  type ReportListQuery,
  type ReportPageQuery,
  reportPageSchema,
  reportSummarySchema,
  reportTrendsSchema,
  responseTimesSchema,
  type TrendRange,
} from '@repo/shared';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * The search, filters and sort as the API reads them from the URL: a list
 * repeats its param once per value, and unset ones are left out.
 */
function feedParams(query: Partial<ReportPageQuery>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of [value].flat()) {
      if (item !== undefined && item !== '') params.append(key, String(item));
    }
  }
  return params.toString();
}

/** Report queries. Invalidating `all()` refreshes the feed and every open report. */
export const reportQueries = {
  all: () => ['reports'] as const,

  /** Every report for the incidents list, newest first. */
  feed: () =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'feed'],
      queryFn: ({ signal }) =>
        api.get('/triage/reports', reportFeedItemSchema.array(), { signal }),
    }),

  /**
   * Every report the search and filters match, in the asked order, for the
   * board. The last list stays up while the next loads.
   */
  list: (query: Partial<ReportListQuery>) =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'feed', 'list', query],
      queryFn: ({ signal }) =>
        api.get(
          `/triage/reports?${feedParams(query)}`,
          reportFeedItemSchema.array(),
          { signal },
        ),
      placeholderData: keepPreviousData,
    }),

  /** One page of the same list, with how many match in all, for the feed and table. */
  page: (query: Partial<ReportPageQuery>) =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'feed', 'page', query],
      queryFn: ({ signal }) =>
        api.get(`/triage/reports/page?${feedParams(query)}`, reportPageSchema, {
          signal,
        }),
      placeholderData: keepPreviousData,
    }),

  /** Open report counts by status and severity, and how many came in today. */
  summary: () =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'summary'],
      queryFn: ({ signal }) =>
        api.get('/triage/reports/summary', reportSummarySchema, { signal }),
    }),

  /**
   * Open reports that need a responder, most urgent first. Refetched every
   * minute because reports join the queue by aging past the review window,
   * which no report event announces.
   */
  attention: () =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'attention'],
      queryFn: ({ signal }) =>
        api.get('/triage/reports/attention', attentionQueueSchema, { signal }),
      refetchInterval: 60_000,
    }),

  /** Median response times this week and last. */
  responseTimes: () =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'response-times'],
      queryFn: ({ signal }) =>
        api.get('/triage/reports/response-times', responseTimesSchema, {
          signal,
        }),
    }),

  /** Report counts over a range for the trend charts. */
  trends: (range: TrendRange) =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'trends', range],
      queryFn: ({ signal }) =>
        api.get(`/triage/reports/trends?range=${range}`, reportTrendsSchema, {
          signal,
        }),
    }),

  /**
   * One report for responders, or null when no report has that ID. Refetched
   * every minute while intake has it open, since the window closes without
   * any report event and the report can be edited once it does.
   */
  detail: (id: string) =>
    queryOptions({
      queryKey: [...reportQueries.all(), 'detail', id],
      queryFn: ({ signal }) =>
        api.getOrNull(`/triage/reports/${id}`, reportDetailSchema, {
          signal,
          // 400 is a malformed ID, which can't match any report either.
          missing: [400, 404],
        }),
      refetchInterval: (query) =>
        query.state.data?.intakeOpen ? 60_000 : false,
    }),
};
