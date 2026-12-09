import {
  broadcastDetailSchema,
  broadcastPageSchema,
  broadcastReachSchema,
  broadcastSummarySchema,
  publicAdvisoryPageSchema,
  publicAdvisorySchema,
  createdReportSchema,
  type BroadcastDetail,
  type BroadcastPageQuery,
  type BroadcastReachQuery,
  type AdvisoryCreate,
  type BroadcastSummary,
  type DashboardReportInput,
  type SurveyCreateInput,
} from '@repo/shared';
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { api, queryString } from '@/lib/api';

const SURVEY_RESPONSE_REFRESH_MS = 15_000;

export function getBroadcastDetailRefetchInterval(
  detail: Pick<BroadcastDetail, 'kind' | 'respondBy'> | null | undefined,
  now: number = Date.now(),
): number | false {
  if (!detail || detail.kind !== 'survey') return false;
  if (detail.respondBy && detail.respondBy.getTime() <= now) return false;
  return SURVEY_RESPONSE_REFRESH_MS;
}

export const broadcastQueries = {
  all: () => ['broadcasts'] as const,

  /** The five most recently sent advisories, newest first. */
  recentAdvisories: () =>
    queryOptions({
      queryKey: [...broadcastQueries.all(), 'advisories', 'recent'],
      queryFn: ({ signal }) =>
        api.get(
          '/broadcasts/advisories/recent',
          broadcastSummarySchema.array(),
          {
            signal,
          },
        ),
    }),

  /**
   * One page of sent broadcasts, searched, filtered and sorted. The last page
   * stays up while the next loads.
   */
  page: (query: Partial<BroadcastPageQuery>) =>
    queryOptions({
      queryKey: [...broadcastQueries.all(), 'page', query],
      queryFn: ({ signal }) =>
        api.get(`/broadcasts?${queryString(query)}`, broadcastPageSchema, {
          signal,
        }),
      placeholderData: keepPreviousData,
    }),

  /** One sent broadcast, refreshing active surveys for newly recorded answers. */
  detail: (id: string) =>
    queryOptions({
      queryKey: [...broadcastQueries.all(), 'detail', id],
      queryFn: ({ signal }) =>
        api.getOrNull(`/broadcasts/${id}`, broadcastDetailSchema, {
          signal,
          missing: [400, 404],
        }),
      refetchInterval: (query) =>
        getBroadcastDetailRefetchInterval(query.state.data),
    }),

  /** Who a broadcast to `target` would reach now; sends nothing. */
  reach: (target: BroadcastReachQuery) =>
    queryOptions({
      queryKey: [...broadcastQueries.all(), 'reach', target],
      queryFn: ({ signal }) =>
        api.post('/broadcasts/reach', target, broadcastReachSchema, {
          signal,
        }),
      // Keeps the last estimate shown while a changed target loads.
      placeholderData: keepPreviousData,
    }),

  /** One page of published advisories for the public site. */
  publicPage: (page: number, barangayId?: string) =>
    queryOptions({
      queryKey: [
        ...broadcastQueries.all(),
        'public',
        'page',
        page,
        barangayId ?? null,
      ],
      queryFn: ({ signal }) => {
        const params = new URLSearchParams({ page: String(page) });
        if (barangayId) params.set('barangay', barangayId);
        return api.get(`/advisories?${params}`, publicAdvisoryPageSchema, {
          signal,
        });
      },
      staleTime: 60_000,
    }),

  /** One published advisory, or null when it is missing or unpublished. */
  publicDetail: (id: string) =>
    queryOptions({
      queryKey: [...broadcastQueries.all(), 'public', 'detail', id],
      queryFn: ({ signal }) =>
        api.getOrNull(`/advisories/${id}`, publicAdvisorySchema, {
          signal,
          missing: [400, 404],
        }),
      staleTime: 60_000,
    }),
};

/** Sends an advisory and adds its persisted result to the recent list. */
export function useCreateAdvisoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdvisoryCreate) =>
      api.post('/broadcasts/advisories', input, broadcastSummarySchema),
    onSuccess: (created) => {
      queryClient.setQueryData<BroadcastSummary[]>(
        broadcastQueries.recentAdvisories().queryKey,
        (current = []) =>
          [created, ...current.filter((item) => item.id !== created.id)].slice(
            0,
            5,
          ),
      );
      void queryClient.invalidateQueries({
        queryKey: broadcastQueries.all(),
      });
    },
  });
}

/** Publishes or unpublishes an advisory, refreshing every broadcast view. */
export function useSetAdvisoryPublishedMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isPublished }: { id: string; isPublished: boolean }) =>
      api.patch(
        `/broadcasts/${id}/publish`,
        { isPublished },
        broadcastDetailSchema,
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(
        broadcastQueries.detail(updated.id).queryKey,
        updated,
      );
      void queryClient.invalidateQueries({
        queryKey: broadcastQueries.all(),
      });
    },
  });
}

/** Sends a check-in survey and refreshes the broadcast history. */
export function useCreateSurveyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SurveyCreateInput) =>
      api.post('/broadcasts/surveys', input, broadcastSummarySchema),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: broadcastQueries.all(),
      }),
  });
}

/** Escalates one survey answer and refreshes the answer/report state. */
export function useEscalateSurveyResponseMutation(broadcastId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      responseId,
      input,
    }: {
      responseId: string;
      input: DashboardReportInput;
    }) =>
      api.post(
        `/broadcasts/${broadcastId}/responses/${responseId}/escalate`,
        input,
        createdReportSchema,
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: broadcastQueries.detail(broadcastId).queryKey,
      }),
  });
}
