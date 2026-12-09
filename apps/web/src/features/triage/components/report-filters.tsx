import { severityLevelSchema } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { ListFilter } from 'lucide-react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { MultiFilter } from '@/components/multi-filter';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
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
import { intakeQueries } from '@/features/intake';
import { label } from '@/lib/format';
import {
  countFilters,
  NO_FILTERS,
  RECEIVED_RANGES,
  type ReceivedRange,
  type ReportFilters as Filters,
  STATUS_FILTERS,
} from '../lib/incidents-search';

// Most severe first, as on the map.
const SEVERITIES = severityLevelSchema.options.toReversed();

const RECEIVED_LABELS: Record<ReceivedRange | 'any', string> = {
  any: 'Any time',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};
const RECEIVED_CHOICES = ['any', ...RECEIVED_RANGES] as const;

/** `options`, plus any of `current` the list doesn't have, as when a URL names a retired type. */
function withCurrent(options: string[], current: string[] = []) {
  return [...options, ...current.filter((value) => !options.includes(value))];
}

/** An empty pick unsets the filter, so the URL leaves it out. */
const orUnset = <T,>(values: T[]) => (values.length ? values : undefined);

/**
 * The toolbar's Filter button and its popover: the same multiselect pickers
 * as the map's, each applied as soon as it changes. The button counts the
 * filters that are set, and Clear unsets them all.
 */
export function ReportFilters({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  // The reports on screen are one page, so the choices come from the reference lists.
  const { data: types = [] } = useQuery(intakeQueries.incidentTypes());
  const { data: barangays = [] } = useQuery(geoQueries.barangays());
  const typesByCode = new Map(types.map((type) => [type.code, type]));
  const typeName = (code: string) => typesByCode.get(code)?.name ?? code;

  const typeOptions = withCurrent(
    types
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((type) => type.code),
    filters.type,
  );
  const active = countFilters(filters);
  const barangayOptions = withCurrent(
    barangays.map(({ name }) => name).sort((a, b) => a.localeCompare(b)),
    filters.barangay,
  );

  // Full width, so the pickers stack in the popover.
  const picker = 'w-full justify-start';

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <ListFilter /> Filter{active > 0 && ` · ${active}`}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2 p-4">
        <PopoverTitle>Filters</PopoverTitle>
        <MultiFilter
          label="Type"
          options={typeOptions}
          optionLabel={typeName}
          renderOption={(code) => (
            <IncidentTypeLabel type={{ code, name: typeName(code) }} />
          )}
          value={filters.type ?? []}
          onChange={(type) => onChange({ type: orUnset(type) })}
          className={picker}
        />
        <MultiFilter
          label="Severity"
          options={SEVERITIES}
          optionLabel={label}
          renderOption={(severity) => <SeverityBadge severity={severity} />}
          value={filters.severity ?? []}
          onChange={(severity) => onChange({ severity: orUnset(severity) })}
          className={picker}
        />
        <MultiFilter
          label="Status"
          options={STATUS_FILTERS}
          optionLabel={label}
          // `open` is several statuses, so it has no badge of its own.
          renderOption={(status) =>
            status === 'open' ? 'Open' : <StatusBadge status={status} />
          }
          value={filters.status ?? []}
          onChange={(status) => onChange({ status: orUnset(status) })}
          className={picker}
        />
        <MultiFilter
          label="Barangay"
          options={barangayOptions}
          optionLabel={(name) => name}
          value={filters.barangay ?? []}
          onChange={(barangay) => onChange({ barangay: orUnset(barangay) })}
          className={picker}
        />
        <Select
          items={RECEIVED_CHOICES.map((value) => ({
            value,
            label: `Received: ${RECEIVED_LABELS[value]}`,
          }))}
          value={filters.received ?? 'any'}
          onValueChange={(next) =>
            onChange({ received: RECEIVED_RANGES.find((r) => r === next) })
          }
        >
          <SelectTrigger aria-label="Received" className={picker}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RECEIVED_CHOICES.map((value) => (
              <SelectItem key={value} value={value}>
                {RECEIVED_LABELS[value]}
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
