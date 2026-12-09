import {
  openReportStatusSchema,
  type ReportFeedItem,
  type ReportStatus,
  reportStatusSchema,
  type SeverityLevel,
  severityLevelSchema,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { MultiFilter } from '@/components/multi-filter';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { reportQueries } from '@/features/triage';
import { label } from '@/lib/format';
// Aliased: `Map` would shadow the built-in Map that typesIn uses.
import { Map as AppMap } from '@/components/map';
import { ReportPins } from './report-pins';
import { SeverityLegend } from './severity-legend';
import { FacilityLegend } from './facility-legend';
import { FacilityPins } from './facility-pins';
import { MapSearch, type SearchResult as SearchHit } from './map-search';
import { SearchResult } from './search-result';
import { DEFAULT_FACILITY_KINDS } from '../lib/facilities';
import { MapControls, useMap } from '@/components/ui/map';

const FOCUS_ZOOM = 16;
/* A slight tilt: still reads as a flat map, with buildings in relief. */
const PITCH_3D = 30;

const OPEN: readonly ReportStatus[] = openReportStatusSchema.options;

/* Most severe first, for the filter and legend. */
const SEVERITIES = severityLevelSchema.options.toReversed();

/* Date filter choices; null days means all time. */
const DATE_RANGES = [
  { value: '1', label: 'Last 24 hours', days: 1 },
  { value: '7', label: 'Last 7 days', days: 7 },
  { value: '30', label: 'Last 30 days', days: 30 },
  { value: 'all', label: 'All time', days: null },
];

/* Each list keeps the values shown; an empty list shows every value. */
type Filters = {
  types: string[];
  severities: SeverityLevel[];
  statuses: ReportStatus[];
  date: string;
};
/* Default filters: every status from the last 7 days. */
const DEFAULT_FILTERS: Filters = {
  types: [],
  severities: [],
  statuses: [...reportStatusSchema.options],
  date: '7',
};

/* True when `value` is picked, or nothing is. */
function allows<T>(picked: T[], value: T | null | undefined) {
  return !picked.length || (value != null && picked.includes(value));
}

/* Keeps the reports that pass every filter. */
function applyFilters(reports: ReportFeedItem[], filters: Filters) {
  const days = DATE_RANGES.find((range) => range.value === filters.date)?.days;
  const since = days ? Date.now() - days * 24 * 60 * 60 * 1000 : null;
  return reports.filter(
    (report) =>
      allows(filters.types, report.incidentType?.id) &&
      allows(filters.severities, report.severity) &&
      allows(filters.statuses, report.status) &&
      (since === null || report.createdAt.getTime() >= since),
  );
}

/* Incident types in the loaded reports. */
function typesIn(reports: ReportFeedItem[]) {
  const types = new Map<string, NonNullable<ReportFeedItem['incidentType']>>();
  for (const report of reports) {
    if (report.incidentType) {
      types.set(report.incidentType.id, report.incidentType);
    }
  }
  return [...types.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/* /dashboard/map: filters and a pin per located report, centered on `focusId` or pinned at `focusPlace` if given. */
// TODO(#66): place reports without a point at their barangay's centroid.
export function IncidentsMap({
  focusId,
  focusPlace,
}: {
  focusId?: string;
  focusPlace?: { label: string; point: { lng: number; lat: number } };
}) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  // Open reports are a small slice of the archive, so fetch only them while
  // the filters show nothing else; a closed status, or a linked report that
  // isn't open, needs every report.
  const openOnly =
    filters.statuses.length > 0 &&
    filters.statuses.every((status) => OPEN.includes(status));
  const openReports = useQuery({
    ...reportQueries.list({ status: ['open'] }),
    enabled: openOnly,
  });
  const focusClosed =
    !!focusId &&
    !!openReports.data &&
    !openReports.data.some((report) => report.id === focusId);
  const everyReport = useQuery({
    ...reportQueries.feed(),
    enabled: !openOnly || focusClosed,
  });
  const { data, isError, refetch } =
    openOnly && !focusClosed ? openReports : everyReport;
  const [facilityKinds, setFacilityKinds] = useState(DEFAULT_FACILITY_KINDS);
  const [searchHit, setSearchHit] = useState<SearchHit | null>(
    focusPlace
      ? { kind: 'place', place: { ...focusPlace, barangay: null } }
      : null,
  );

  /* Updates one filter. */
  const setFilter =
    <K extends keyof Filters>(key: K) =>
    (value: Filters[K]) =>
      setFilters((current) => ({ ...current, [key]: value }));

  const types = useMemo(
    () => new Map(typesIn(data ?? []).map((type) => [type.id, type])),
    [data],
  );

  /* Reports that pass the filters; the linked report stays even when they'd hide it. */
  const pinned = useMemo(() => {
    if (!data) return [];
    const shown = applyFilters(data, filters);
    const focused = data.find((report) => report.id === focusId);
    if (focused && !shown.includes(focused)) shown.push(focused);
    return shown;
  }, [data, filters, focusId]);

  const focusPoint = data?.find((report) => report.id === focusId)?.location;

  /* -m-4 cancels the layout's padding so the map fills the page. */
  return (
    <div className="relative -m-4 h-[calc(100%+2rem)] overflow-hidden md:rounded-b-xl">
      <AppMap className="size-full" pitch={PITCH_3D}>
        {/* Facility markers are z-0 and incident markers z-1, so incidents stay on top whenever a kind is toggled on. */}
        <FacilityPins kinds={facilityKinds} />
        <ReportPins reports={pinned} focusId={focusId} />
        {focusPoint && <FlyTo lngLat={focusPoint} />}
        {searchHit && <SearchResult result={searchHit} />}
        <MapControls
          showCompass
          showLocate
          show3d
          pitch3d={PITCH_3D}
          showFullscreen
        />
      </AppMap>

      {/* z-10 keeps pins from drawing over the controls; popups (z-20) still open above. */}
      <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
        {/* Search first, like map apps; full width on phones so the filters wrap below. */}
        <MapSearch onPick={setSearchHit} className="w-full sm:w-72" />
        <MultiFilter
          label="Type"
          options={[...types.keys()]}
          optionLabel={(id) => types.get(id)?.name ?? id}
          renderOption={(id) => <IncidentTypeLabel type={types.get(id)!} />}
          value={filters.types}
          onChange={setFilter('types')}
          size="sm"
          className="bg-background shadow-sm"
        />
        <MultiFilter
          label="Severity"
          options={SEVERITIES}
          optionLabel={label}
          renderOption={(severity) => <SeverityBadge severity={severity} />}
          value={filters.severities}
          onChange={setFilter('severities')}
          size="sm"
          className="bg-background shadow-sm"
        />
        <MultiFilter
          label="Status"
          options={reportStatusSchema.options}
          optionLabel={label}
          renderOption={(status) => <StatusBadge status={status} />}
          value={filters.statuses}
          onChange={setFilter('statuses')}
          size="sm"
          className="bg-background shadow-sm"
        />
        <Select
          items={DATE_RANGES.map((range) => ({
            value: range.value,
            label: `Date: ${range.label}`,
          }))}
          value={filters.date}
          onValueChange={(next) => next !== null && setFilter('date')(next)}
        >
          <SelectTrigger
            aria-label="Date"
            size="sm"
            className="bg-background shadow-sm"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DATE_RANGES.map((range) => (
              <SelectItem key={range.value} value={range.value}>
                {range.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {isError && (
          <div
            role="alert"
            className="ml-auto flex items-center gap-2 rounded-md border bg-background py-1 pr-1 pl-3 text-sm shadow-sm"
          >
            Couldn't load reports.
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        )}
      </div>

      <div className="absolute bottom-3 left-3 flex flex-col gap-2">
        <FacilityLegend value={facilityKinds} onChange={setFacilityKinds} />
        <SeverityLegend />
      </div>
    </div>
  );
}
/* Centers the map on a point once the map is ready. */
function FlyTo({
  lngLat: { lng, lat },
}: {
  lngLat: { lng: number; lat: number };
}) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (map && isLoaded) map.flyTo({ center: [lng, lat], zoom: FOCUS_ZOOM });
  }, [map, isLoaded, lng, lat]);
  return null;
}
