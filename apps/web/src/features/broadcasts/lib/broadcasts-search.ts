import {
  broadcastKindSchema,
  broadcastSortSchema,
  DEFAULT_BROADCAST_SORT,
  hazardTypeSchema,
  receivedRangeSchema,
  type BroadcastFilters,
  type BroadcastSort,
} from '@repo/shared';
import { z } from 'zod';
import { laterPage, list, oneOf, pick, text } from '@/lib/search-params';

export type { BroadcastFilters, BroadcastSort };
export { DEFAULT_BROADCAST_SORT };

/** Every filter unset, to clear them in one navigation. */
export const NO_FILTERS: BroadcastFilters = {
  kind: undefined,
  hazard: undefined,
  barangay: undefined,
  sent: undefined,
};

/** How many filters are set. */
export function countFilters({
  kind,
  hazard,
  barangay,
  sent,
}: BroadcastFilters) {
  return [kind, hazard, barangay, sent].filter(Boolean).length;
}

/** `/dashboard/broadcasts` search params; a missing one means its default. */
export interface BroadcastsSearch extends BroadcastFilters {
  /** Text the title or message must contain. */
  search?: string;
  /** The list's order; newest first when missing. */
  sort?: BroadcastSort;
  /** The list's page; the first when missing. */
  page?: number;
}

/** A barangay ID; the API rejects anything else. */
const isBarangayId = (item: string): item is string =>
  z.uuid().safeParse(item).success;

/** Keeps the known values of each param and drops anything else. */
export function parseBroadcastsSearch(
  search: Record<string, unknown>,
): BroadcastsSearch {
  const sort = pick(broadcastSortSchema.options, search.sort);
  return {
    search: text(search.search),
    sort: sort === DEFAULT_BROADCAST_SORT ? undefined : sort,
    page: laterPage(search.page),
    kind: list(search.kind, oneOf(broadcastKindSchema.options)),
    hazard: list(search.hazard, oneOf(hazardTypeSchema.options)),
    barangay: list(search.barangay, isBarangayId),
    sent: pick(receivedRangeSchema.options, search.sent),
  };
}
