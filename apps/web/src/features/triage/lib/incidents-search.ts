import {
  type ReceivedRange,
  receivedRangeSchema,
  type ReportFilters,
  type ReportSort,
  reportSortSchema,
  reportStatusFilterSchema,
  severityLevelSchema,
  type SortDir,
  sortDirSchema,
} from '@repo/shared';

export type { ReceivedRange, ReportFilters, ReportSort, SortDir };

/** The ways `/dashboard/incidents` draws its reports. */
export const INCIDENT_VIEWS = ['feed', 'table', 'board'] as const;
export type IncidentView = (typeof INCIDENT_VIEWS)[number];

/** The fields reports can be sorted by. */
export const REPORT_SORTS = reportSortSchema.options;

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

/** `/dashboard/incidents` search params; a missing one means its default. */
export interface IncidentsSearch extends ReportFilters {
  view?: IncidentView;
  report?: string;
  sort?: ReportSort;
  dir?: SortDir;
  /** The feed and table's page; the first when missing. */
  page?: number;
}

/** Keeps the known values of each param and drops anything else. */
export function parseIncidentsSearch(
  search: Record<string, unknown>,
): IncidentsSearch {
  const pick = <T extends string>(options: readonly T[], value: unknown) =>
    options.find((option) => option === value);
  const text = (value: unknown) =>
    typeof value === 'string' && value ? value : undefined;
  return {
    view: pick(INCIDENT_VIEWS, search.view),
    report: typeof search.report === 'string' ? search.report : undefined,
    sort: pick(REPORT_SORTS, search.sort),
    dir: pick(sortDirSchema.options, search.dir),
    page:
      Number.isInteger(search.page) && (search.page as number) > 1
        ? (search.page as number)
        : undefined,
    type: text(search.type),
    severity: pick(severityLevelSchema.options, search.severity),
    status: pick(STATUS_FILTERS, search.status),
    barangay: text(search.barangay),
    received: pick(RECEIVED_RANGES, search.received),
  };
}
