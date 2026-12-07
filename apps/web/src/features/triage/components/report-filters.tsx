import { severityLevelSchema } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { ListFilter } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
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

type Option = { value: string; label: string };

// Most severe first.
const SEVERITY_OPTIONS = severityLevelSchema.options
  .toReversed()
  .map((value) => ({ value, label: label(value) }));

const STATUS_OPTIONS = STATUS_FILTERS.map((value) => ({
  value,
  label: label(value),
}));

const RECEIVED_LABELS: Record<ReceivedRange, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};
const RECEIVED_OPTIONS = RECEIVED_RANGES.map((value) => ({
  value,
  label: RECEIVED_LABELS[value],
}));

/** `options`, plus `current` when the URL names a value the list doesn't have. */
function withCurrent(options: Option[], current?: string) {
  if (!current || options.some((option) => option.value === current)) {
    return options;
  }
  return [...options, { value: current, label: current }];
}

/**
 * The toolbar's Filter button and its popover: one searchable picker per
 * filter, each applied as soon as it changes. The button counts the filters that are set.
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
  const active = countFilters(filters);

  const typeOptions = withCurrent(
    types.map((type) => ({ value: type.code, label: type.name })),
    filters.type,
  );
  const barangayOptions = withCurrent(
    barangays
      .map(({ name }) => ({ value: name, label: name }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    filters.barangay,
  );

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <ListFilter /> Filter{active > 0 && ` · ${active}`}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-3 p-4">
        <PopoverTitle>Filters</PopoverTitle>
        <FilterSelect
          label="Type"
          all="All types"
          options={typeOptions}
          value={filters.type}
          onChange={(type) => onChange({ type })}
        />
        <FilterSelect
          label="Severity"
          all="All severities"
          options={SEVERITY_OPTIONS}
          value={filters.severity}
          onChange={(severity) => onChange({ severity })}
        />
        <FilterSelect
          label="Status"
          all="All statuses"
          options={STATUS_OPTIONS}
          value={filters.status}
          onChange={(status) => onChange({ status })}
        />
        <FilterSelect
          label="Barangay"
          all="All barangays"
          options={barangayOptions}
          value={filters.barangay}
          onChange={(barangay) => onChange({ barangay })}
        />
        <FilterSelect
          label="Received"
          all="Any time"
          options={RECEIVED_OPTIONS}
          value={filters.received}
          onChange={(received) => onChange({ received })}
        />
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

/** One labeled, searchable picker; emptying it unsets the filter, and `all` reads in its place. */
function FilterSelect<T extends string>({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string;
  all: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  type Item = (typeof options)[number];
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Combobox
        items={options}
        value={options.find((option) => option.value === value) ?? null}
        onValueChange={(option: Item | null) => onChange(option?.value)}
        itemToStringLabel={(option: Item) => option.label}
        isItemEqualToValue={(a: Item, b: Item) => a.value === b.value}
      >
        <ComboboxInput id={id} placeholder={all} showClear />
        <ComboboxContent>
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>
            {(option: Item) => (
              <ComboboxItem key={option.value} value={option}>
                {option.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
