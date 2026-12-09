import {
  DEFAULT_REPORT_SORT,
  type ReceivedRange,
  receivedRangeSchema,
  type ReportFilters,
  type ReportSort,
  type ReportSortField,
  reportSortFieldSchema,
  reportSortSchema,
  reportStatusFilterSchema,
  severityLevelSchema,
  type SortDir,
  parseReportSort,
} from '@repo/shared';

export type {
  ReceivedRange,
  ReportFilters,
  ReportSort,
  ReportSortField,
  SortDir,
};
export { DEFAULT_REPORT_SORT, parseReportSort };

/** The ways `/dashboard/incidents` draws its reports. */
export const INCIDENT_VIEWS = ['feed', 'table', 'board'] as const;
export type IncidentView = (typeof INCIDENT_VIEWS)[number];

/** The fields reports can be sorted by. */
export const REPORT_SORT_FIELDS = reportSortFieldSchema.options;

/** Status filter choices; `open` stands for every open status. */
export const STATUS_FILTERS = reportStatusFilterSchema.options;

/** Time received choices: since Philippine midnight, or the last 7 or 30 days. */
export const RECEIVED_RANGES = receivedRangeSchema.options;

/** Every filter unset, to clear them in one navigation. */
export const NO_FILTERS: ReportFilters = {
  type: undefined,
  severity: undefined,
  status: undefined,
  barangay: undefined,
  received: undefined,
};

/** How many filters are set. */
export function countFilters(filters: ReportFilters) {
  const { type, severity, status, barangay, received } = filters;
  return [type, severity, status, barangay, received].filter(Boolean).length;
}

/** True when `sort` is the default order, which the URL leaves out. */
export function isDefaultSort(sort: readonly ReportSort[]) {
  return (
    sort.length === DEFAULT_REPORT_SORT.length &&
    sort.every((key, i) => key === DEFAULT_REPORT_SORT[i])
  );
}

/** `/dashboard/incidents` search params; a missing one means its default. */
export interface IncidentsSearch extends ReportFilters {
  view?: IncidentView;
  report?: string;
  /** Text the reports must contain. */
  search?: string;
  /** Sort keys by priority; the triage order when missing. */
  sort?: ReportSort[];
  /** The feed and table's page; the first when missing. */
  page?: number;
}

/** One value or a list, as the known values it holds, each once; undefined when none is known. */
function list<T extends string>(
  value: unknown,
  known: (item: string) => item is T,
): T[] | undefined {
  const items = (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === 'string')
    .filter(known);
  const unique = [...new Set(items)];
  return unique.length ? unique : undefined;
}

const oneOf =
  <T extends string>(options: readonly T[]) =>
  (item: string): item is T =>
    (options as readonly string[]).includes(item);
const nonEmpty = (item: string): item is string => item.trim() !== '';

/** Sort keys from the URL, keeping the first key for each field. */
function sortKeys(value: unknown) {
  const keys = list(value, oneOf(reportSortSchema.options));
  const seen = new Set<ReportSortField>();
  const unique = keys?.filter((key) => {
    const { field } = parseReportSort(key);
    if (seen.has(field)) return false;
    seen.add(field);
    return true;
  });
  return unique && !isDefaultSort(unique) ? unique : undefined;
}

/**
 * Keeps the known values of each param and drops anything else. List params
 * accept one value too, so older single-value links still work.
 */
export function parseIncidentsSearch(
  search: Record<string, unknown>,
): IncidentsSearch {
  const pick = <T extends string>(options: readonly T[], value: unknown) =>
    options.find((option) => option === value);
  // The router reads `?search=112` as a number, so numbers count as text.
  const text = (value: unknown) => {
    const trimmed = typeof value === 'number' ? String(value) : value;
    return typeof trimmed === 'string' && trimmed.trim()
      ? trimmed.trim()
      : undefined;
  };
  return {
    view: pick(INCIDENT_VIEWS, search.view),
    report: typeof search.report === 'string' ? search.report : undefined,
    search: text(search.search),
    sort: sortKeys(search.sort),
    page:
      Number.isInteger(search.page) && (search.page as number) > 1
        ? (search.page as number)
        : undefined,
    type: list(search.type, nonEmpty),
    severity: list(search.severity, oneOf(severityLevelSchema.options)),
    status: list(search.status, oneOf(STATUS_FILTERS)),
    barangay: list(search.barangay, nonEmpty),
    received: pick(RECEIVED_RANGES, search.received),
  };
}
