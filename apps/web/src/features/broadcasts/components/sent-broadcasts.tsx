import { BROADCAST_PAGE_SIZE, broadcastSortSchema } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Radio, SearchIcon } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useSearchText } from '@/hooks/use-search-text';
import { BroadcastCard } from './broadcast-card';
import { BroadcastFilters } from './broadcast-filters';
import {
  type BroadcastSort,
  type BroadcastsSearch,
  countFilters,
  DEFAULT_BROADCAST_SORT,
  NO_FILTERS,
} from '../lib/broadcasts-search';
import { broadcastQueries } from '../queries';

const SORT_LABELS: Record<BroadcastSort, string> = {
  'sent.desc': 'Newest first',
  'sent.asc': 'Oldest first',
  'title.asc': 'Title A–Z',
  'title.desc': 'Title Z–A',
};

/**
 * Sent broadcasts, searched, filtered, sorted and paginated by the API from
 * the URL (`?search=`, the filters, `?sort=`, `?page=`), scrolling under a
 * fixed header.
 */
export function SentBroadcasts({
  params: { search = '', sort = DEFAULT_BROADCAST_SORT, page = 1, ...filters },
}: {
  params: BroadcastsSearch;
}) {
  const navigate = useNavigate();

  // Changes some search params and keeps the rest.
  function setSearchParams(params: BroadcastsSearch, replace = false) {
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, ...params }),
      replace,
    });
  }

  // A new search, sort or filter changes which broadcasts match, so it starts at the first page.
  function setListParams(params: BroadcastsSearch, replace = false) {
    setSearchParams({ page: undefined, ...params }, replace);
  }

  // `?search=` follows the box once typing pauses, replacing the history
  // entry so Back doesn't step through every word.
  const [text, setText] = useSearchText(search, (next) =>
    setListParams({ search: next || undefined }, true),
  );

  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.page({ page, search, sort, ...filters }),
  );
  const pageCount = Math.ceil((data?.total ?? 0) / BROADCAST_PAGE_SIZE);
  const pageStart = (page - 1) * BROADCAST_PAGE_SIZE;
  const filtered = countFilters(filters) > 0;

  return (
    <section
      aria-labelledby="sent-broadcasts"
      className="flex flex-col gap-3 md:h-full md:min-h-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sent-broadcasts" className="font-medium">
          Broadcasts
        </h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <InputGroup className="w-full sm:w-64">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search broadcasts"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Search broadcasts"
            />
          </InputGroup>
          <BroadcastFilters filters={filters} onChange={setListParams} />
          <Select
            items={broadcastSortSchema.options.map((value) => ({
              value,
              label: SORT_LABELS[value],
            }))}
            value={sort}
            onValueChange={(next) => {
              const value = broadcastSortSchema.options.find((s) => s === next);
              // The default order stays out of the URL.
              setListParams({
                sort: value === DEFAULT_BROADCAST_SORT ? undefined : value,
              });
            }}
          >
            <SelectTrigger aria-label="Sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {broadcastSortSchema.options.map((value) => (
                <SelectItem key={value} value={value}>
                  {SORT_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-3 md:flex-1 md:overflow-y-auto md:overscroll-contain">
        {isPending ? (
          <div
            aria-busy="true"
            aria-label="Loading broadcasts"
            className="contents"
          >
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : isError ? (
          <LoadError what="broadcasts" onRetry={() => void refetch()} />
        ) : data.items.length ? (
          data.items.map((broadcast) => (
            <BroadcastCard key={broadcast.id} broadcast={broadcast} />
          ))
        ) : (
          <Empty className="rounded-xl border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Radio />
              </EmptyMedia>
              <EmptyTitle>
                {filtered
                  ? 'No broadcasts match your filters'
                  : search
                    ? 'No broadcasts match your search'
                    : 'No broadcasts yet'}
              </EmptyTitle>
            </EmptyHeader>
            {/* Filters are named first: clearing them is one click away. */}
            {filtered && (
              <EmptyContent>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setListParams(NO_FILTERS)}
                >
                  Clear filters
                </Button>
              </EmptyContent>
            )}
          </Empty>
        )}
      </div>
      {data && pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            Showing {pageStart + 1}–
            {Math.min(pageStart + data.items.length, data.total)} of{' '}
            {data.total} broadcasts
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() =>
                setSearchParams({ page: page > 2 ? page - 1 : undefined })
              }
            >
              Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {page} of {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setSearchParams({ page: page + 1 })}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
