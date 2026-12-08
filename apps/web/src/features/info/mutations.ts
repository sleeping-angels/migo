import {
  knowledgeEntrySchema,
  type KnowledgeEntryCreate,
  type KnowledgeEntryUpdate,
  officeInfoSchema,
  type OfficeInfoUpdate,
} from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { infoQueries } from './queries';

/** Refetches the admin list and the public FAQ that reads it. */
function useInvalidateKnowledge() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries(infoQueries.knowledge()),
      queryClient.invalidateQueries(infoQueries.faq()),
    ]);
}

export function useCreateKnowledgeEntryMutation() {
  const invalidate = useInvalidateKnowledge();
  return useMutation({
    mutationFn: (input: KnowledgeEntryCreate) =>
      api.post('/info/knowledge', input, knowledgeEntrySchema),
    onSuccess: invalidate,
  });
}

/** Edits, retires or restores one entry. */
export function useUpdateKnowledgeEntryMutation(id: string) {
  const invalidate = useInvalidateKnowledge();
  return useMutation({
    mutationFn: (changes: KnowledgeEntryUpdate) =>
      api.patch(`/info/knowledge/${id}`, changes, knowledgeEntrySchema),
    onSuccess: invalidate,
  });
}

/** Refetches the office details the public page and chat read. */
export function useUpdateOfficeInfoMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: OfficeInfoUpdate) =>
      api.put('/info/office', values, officeInfoSchema),
    onSuccess: () => queryClient.invalidateQueries(infoQueries.office()),
  });
}
