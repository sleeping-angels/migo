import {
  broadcastKindSchema,
  hazardTypeSchema,
  receivedRangeSchema,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { ListFilter } from 'lucide-react';
import { MultiFilter } from '@/components/multi-filter';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { geoQueries } from '@/features/geo';
import { label, RANGE_LABELS } from '@/lib/format';
import {
  type BroadcastFilters as Filters,
  countFilters,
  NO_FILTERS,
} from '../lib/broadcasts-search';

const SENT_RANGES = receivedRangeSchema.options;
const SENT_CHOICES = ['any', ...SENT_RANGES] as const;

/** An empty pick unsets the filter, so the URL leaves it out. */
const orUnset = <T,>(values: T[]) => (values.length ? values : undefined);

/**
 * The broadcast list's Filter button and its popover, as on the incidents
 * page: each picker applies as soon as it changes, the button counts the
 * filters that are set, and Clear unsets them all.
 */
export function BroadcastFilters({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const { data: barangays = [] } = useQuery(geoQueries.barangays());
  const barangayNames = new Map(barangays.map(({ id, name }) => [id, name]));
  const barangayOptions = barangays
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ id }) => id);
  const active = countFilters(filters);

  // Full width, so the pickers stack in the popover.
  const picker = 'w-full justify-start';

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <ListFilter /> Filter{active > 0 && ` · ${active}`}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-2 p-4">
        <PopoverTitle>Filters</PopoverTitle>
        <MultiFilter
          label="Kind"
          options={broadcastKindSchema.options}
          optionLabel={label}
          value={filters.kind ?? []}
          onChange={(kind) => onChange({ kind: orUnset(kind) })}
          className={picker}
        />
        <MultiFilter
          label="Hazard"
          options={hazardTypeSchema.options}
          optionLabel={label}
          value={filters.hazard ?? []}
          onChange={(hazard) => onChange({ hazard: orUnset(hazard) })}
          className={picker}
        />
        <MultiFilter
          label="Barangay"
          options={barangayOptions}
          optionLabel={(id) => barangayNames.get(id) ?? 'Unknown barangay'}
          value={filters.barangay ?? []}
          onChange={(barangay) => onChange({ barangay: orUnset(barangay) })}
          className={picker}
        />
        <Select
          items={SENT_CHOICES.map((value) => ({
            value,
            label: `Sent: ${RANGE_LABELS[value]}`,
          }))}
          value={filters.sent ?? 'any'}
          onValueChange={(next) =>
            onChange({ sent: SENT_RANGES.find((r) => r === next) })
          }
        >
          <SelectTrigger aria-label="Sent" className={picker}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SENT_CHOICES.map((value) => (
              <SelectItem key={value} value={value}>
                {RANGE_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="sm"
          className="self-end"
          disabled={!active}
          onClick={() => onChange(NO_FILTERS)}
        >
          Clear
        </Button>
      </PopoverContent>
    </Popover>
  );
}
