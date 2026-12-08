import {
  faqEntrySchema,
  hotlineSchema,
  knowledgeEntrySchema,
  officeInfoSchema,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * Office info, hotlines and knowledge-base answers, each a `queryOptions`
 * keyed under `all()` (docs/architecture.md).
 */
export const infoQueries = {
  all: () => ['info'] as const,

  /** Active knowledge-base answers, by title. */
  faq: () =>
    queryOptions({
      queryKey: [...infoQueries.all(), 'faq'],
      queryFn: ({ signal }) =>
        api.get('/info/faq', faqEntrySchema.array(), { signal }),
    }),

  /** Public agencies' numbers, by name. */
  hotlines: () =>
    queryOptions({
      queryKey: [...infoQueries.all(), 'hotlines'],
      queryFn: ({ signal }) =>
        api.get('/info/hotlines', hotlineSchema.array(), { signal }),
    }),

  /** The office details `/info` shows and chat answers from. */
  office: () =>
    queryOptions({
      queryKey: [...infoQueries.all(), 'office'],
      queryFn: ({ signal }) =>
        api.get('/info/office', officeInfoSchema, { signal }),
    }),

  /** Every knowledge-base entry, retired ones included. */
  knowledge: () =>
    queryOptions({
      queryKey: [...infoQueries.all(), 'knowledge'],
      queryFn: ({ signal }) =>
        api.get('/info/knowledge', knowledgeEntrySchema.array(), { signal }),
    }),
};
