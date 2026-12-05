/** The ways `/dashboard/incidents` draws its reports. */
export const INCIDENT_VIEWS = ['feed', 'table', 'board'] as const;
export type IncidentView = (typeof INCIDENT_VIEWS)[number];

/** The fields reports can be sorted by. */
export const REPORT_SORTS = ['received', 'severity', 'type'] as const;
export type ReportSort = (typeof REPORT_SORTS)[number];
export type SortDir = 'asc' | 'desc';

/** `/dashboard/incidents` search params; a missing one means its default. */
export interface IncidentsSearch {
  view?: IncidentView;
  report?: string;
  sort?: ReportSort;
  dir?: SortDir;
}

/** Keeps the known values of each param and drops anything else. */
export function parseIncidentsSearch(
  search: Record<string, unknown>,
): IncidentsSearch {
  const pick = <T extends string>(options: readonly T[], value: unknown) =>
    options.find((option) => option === value);
  return {
    view: pick(INCIDENT_VIEWS, search.view),
    report: typeof search.report === 'string' ? search.report : undefined,
    sort: pick(REPORT_SORTS, search.sort),
    dir: pick(['asc', 'desc'] as const, search.dir),
  };
}
