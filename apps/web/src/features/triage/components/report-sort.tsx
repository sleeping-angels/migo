import {
  ArrowDownUp,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarClock,
  Check,
  type LucideIcon,
  Shapes,
  Signal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  DEFAULT_REPORT_SORT,
  isDefaultSort,
  parseReportSort,
  REPORT_SORT_FIELDS,
  type ReportSort,
  type ReportSortField,
  type SortDir,
} from '../lib/incidents-search';

const FIELDS: Record<
  ReportSortField,
  { label: string; icon: LucideIcon; first: SortDir }
> = {
  received: { label: 'Received', icon: CalendarClock, first: 'desc' },
  severity: { label: 'Severity', icon: Signal, first: 'desc' },
  type: { label: 'Type', icon: Shapes, first: 'asc' },
};

const flip = (dir: SortDir): SortDir => (dir === 'asc' ? 'desc' : 'asc');

const key = (field: ReportSortField, dir: SortDir): ReportSort =>
  `${field}.${dir}`;

/**
 * The sort after clicking `field`: an unsorted field joins last in its
 * natural direction (newest, most severe, A–Z), a second click reverses it,
 * and a third removes it. Removing the last key leaves the default.
 */
function toggle(sort: ReportSort[], field: ReportSortField): ReportSort[] {
  const index = sort.findIndex((k) => parseReportSort(k).field === field);
  const { first } = FIELDS[field];
  if (index === -1) return [...sort, key(field, first)];
  const { dir } = parseReportSort(sort[index]!);
  if (dir === first) {
    return sort.map((k, i) => (i === index ? key(field, flip(dir)) : k));
  }
  const rest = sort.filter((_, i) => i !== index);
  return rest.length ? rest : DEFAULT_REPORT_SORT;
}

/**
 * The toolbar's Sort menu: every sortable field, with a check, its direction
 * and its priority once it sorts, as GitHub's project views show it.
 */
export function ReportSortMenu({
  sort,
  onChange,
}: {
  sort: ReportSort[];
  onChange: (sort: ReportSort[]) => void;
}) {
  const keys = sort.map(parseReportSort);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <ArrowDownUp /> Sort · {sort.length}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuGroup>
          {REPORT_SORT_FIELDS.map((field) => {
            const index = keys.findIndex((k) => k.field === field);
            const active = keys[index];
            const { label, icon: Icon } = FIELDS[field];
            const DirIcon =
              active?.dir === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow;
            return (
              <DropdownMenuItem
                key={field}
                closeOnClick={false}
                aria-label={
                  active
                    ? `${label}, ${active.dir === 'asc' ? 'ascending' : 'descending'}, sort ${index + 1}`
                    : label
                }
                onClick={() => onChange(toggle(sort, field))}
              >
                <Check className={active ? undefined : 'invisible'} />
                <Icon className="text-muted-foreground" />
                {label}
                {active && (
                  <span className="ml-auto flex items-center gap-0.5 text-xs text-muted-foreground tabular-nums">
                    <DirIcon />
                    {index + 1}
                  </span>
                )}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          closeOnClick={false}
          className="justify-end"
          disabled={isDefaultSort(sort)}
          onClick={() => onChange(DEFAULT_REPORT_SORT)}
        >
          Reset to default
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
