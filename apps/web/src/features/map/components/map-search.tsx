import { type Barangay, barangayKey, type Place } from '@repo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { geoQueries } from '@/features/geo';
import { cn } from '@/lib/utils';
import { SearchIcon } from 'lucide-react';
import { InputGroupAddon } from '@/components/ui/input-group';

/** What a search landed on: a barangay to frame or a place to pin. */
export type SearchResult =
  { kind: 'barangay'; barangay: Barangay } | { kind: 'place'; place: Place };

/** Barangay suggestions shown while typing. */
const MAX_SUGGESTIONS = 5;

/* Barangays whose key starts with the query's first, then ones containing it. */
function suggest(barangays: Barangay[], query: string): SearchResult[] {
  const key = barangayKey(query);
  if (!key) return [];
  const starts: Barangay[] = [];
  const contains: Barangay[] = [];
  for (const barangay of barangays) {
    const name = barangayKey(barangay.name);
    if (name.startsWith(key)) starts.push(barangay);
    else if (name.includes(key)) contains.push(barangay);
  }
  return [...starts, ...contains]
    .slice(0, MAX_SUGGESTIONS)
    .map((barangay) => ({ kind: 'barangay', barangay }));
}

/* The text a result shows in the list and the box. */
function resultLabel(result: SearchResult) {
  return result.kind === 'barangay' ? result.barangay.name : result.place.label;
}

/* Unique per result, so the list can tell items apart. */
function resultKey(result: SearchResult) {
  return result.kind === 'barangay'
    ? `barangay:${result.barangay.id}`
    : `place:${result.place.label}:${result.place.point.lng},${result.place.point.lat}`;
}

type Status = 'idle' | 'searching' | 'none' | 'unavailable';

const STATUS_TEXT: Record<Status, string | null> = {
  idle: null,
  searching: 'Searching…',
  none: 'No place in Miagao matches.',
  unavailable: 'Place search is unavailable. Try again or pan the map.',
};

/**
 * The map's place search: barangays match as you type; streets and landmarks
 * are searched on Enter, since Nominatim's policy forbids autocomplete.
 */
export function MapSearch({
  onPick,
  className,
}: {
  /** Called with the picked result, or null when the search is cleared. */
  onPick: (result: SearchResult | null) => void;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const { data: barangays = [] } = useQuery(geoQueries.barangays());
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<SearchResult | null>(null);
  // Places for the last Enter; null shows barangay suggestions instead.
  const [places, setPlaces] = useState<SearchResult[] | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [open, setOpen] = useState(false);
  // The item the keyboard or pointer is on; Enter picks it instead of searching.
  const highlighted = useRef<SearchResult | undefined>(undefined);
  // Only the latest search's answer is applied.
  const searchId = useRef(0);

  const items = useMemo(
    () => places ?? suggest(barangays, query),
    [places, barangays, query],
  );

  /* Shows `result` on the map and in the box. */
  function pick(result: SearchResult | null) {
    searchId.current++;
    setPicked(result);
    setQuery(result ? resultLabel(result) : '');
    setPlaces(null);
    setStatus('idle');
    setOpen(false);
    onPick(result);
  }

  /* Enter: an exact barangay name wins; otherwise geocode through the API. */
  async function search() {
    const text = query.trim();
    if (!text) return;
    const exact = barangays.find(
      (barangay) => barangayKey(barangay.name) === barangayKey(text),
    );
    if (exact) {
      pick({ kind: 'barangay', barangay: exact });
      return;
    }
    const id = ++searchId.current;
    setStatus('searching');
    try {
      const found = await queryClient.fetchQuery(geoQueries.places(text));
      if (id !== searchId.current) return;
      if (found.length === 1) {
        pick({ kind: 'place', place: found[0]! });
      } else if (found.length === 0) {
        setStatus('none');
      } else {
        setPlaces(found.map((place) => ({ kind: 'place', place })));
        setStatus('idle');
        setOpen(true);
      }
    } catch {
      if (id === searchId.current) setStatus('unavailable');
    }
  }

  const message = STATUS_TEXT[status];

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <Combobox<SearchResult>
        items={items}
        filter={null}
        value={picked}
        onValueChange={(result) => pick(result)}
        inputValue={query}
        onInputValueChange={(text, { reason }) => {
          // Typing and the clear button only; Base UI's reset on close would wipe the search.
          if (reason !== 'input-change' && reason !== 'clear-press') return;
          setQuery(text);
          setPlaces(null);
          setStatus('idle');
          setOpen(!!text);
          if (!text) pick(null);
        }}
        open={open}
        onOpenChange={setOpen}
        onItemHighlighted={(result) => {
          highlighted.current = result;
        }}
        itemToStringLabel={resultLabel}
        isItemEqualToValue={(a, b) => resultKey(a) === resultKey(b)}
      >
        <ComboboxInput
          aria-label="Search places"
          placeholder="Search a barangay or place"
          showTrigger={false}
          showClear={!!query}
          className="w-full bg-background shadow-sm"
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            // A closing list keeps its highlight until it unmounts.
            if (open && highlighted.current) return;
            event.preventDefault();
            void search();
          }}
        >
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent>
          <ComboboxList>
            {(result: SearchResult) => (
              <ComboboxItem key={resultKey(result)} value={result}>
                <span className="truncate">{resultLabel(result)}</span>
                <span className="ml-auto shrink-0 pr-5 text-xs text-muted-foreground">
                  {result.kind === 'barangay'
                    ? 'Barangay'
                    : result.place.barangay?.name}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
          {!places && (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              Press Enter to search streets and landmarks.
            </p>
          )}
        </ComboboxContent>
      </Combobox>
      <p
        role="status"
        className={cn(
          'w-fit rounded-md bg-background px-2 py-1 text-xs shadow-sm',
          !message && 'sr-only',
        )}
      >
        {message}
      </p>
    </div>
  );
}
