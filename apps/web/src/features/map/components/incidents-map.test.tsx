import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import type { Facility, FacilityKind } from '../lib/facilities';
import { IncidentsMap } from './incidents-map';

/* A fake map: each marker renders its longitude, and the camera records flights and framings. */
const { flyTo, fitBounds } = vi.hoisted(() => ({
  flyTo: vi.fn(),
  fitBounds: vi.fn(),
}));
vi.mock('@/components/map', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui/map', () => ({
  MapMarker: ({ longitude }: { longitude: number }) => (
    <span data-testid="pin" data-lng={longitude} />
  ),
  MarkerContent: () => null,
  MarkerPopup: () => null,
  MapControls: () => null,
  MapGeoJSON: ({ id }: { id: string }) => <span data-testid={id} />,
  useMap: () => ({
    map: { flyTo, fitBounds },
    isLoaded: true,
    resolvedTheme: 'light',
  }),
}));

/* The search is tested on its own; here it's buttons that pick a result. */
const SEARCHED = {
  barangay: {
    id: '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
    name: 'Tacas',
    centroid: { lng: 122.23, lat: 10.64 },
    boundary: {
      type: 'MultiPolygon' as const,
      coordinates: [
        [
          [
            [122.22, 10.63],
            [122.24, 10.63],
            [122.24, 10.65],
            [122.22, 10.63],
          ],
        ],
      ],
    },
    isCoastal: true,
    isUpland: false,
    hazards: [],
  },
  place: {
    label: 'Miag-ao Church, Zulueta Avenue, Bolho',
    point: { lng: 122.235, lat: 10.64 },
    barangay: null,
  },
};
vi.mock('./map-search', () => ({
  MapSearch: ({ onPick }: { onPick: (result: unknown) => void }) => (
    <>
      <button onClick={() => onPick({ kind: 'place', place: SEARCHED.place })}>
        Search place
      </button>
      <button
        onClick={() =>
          onPick({ kind: 'barangay', barangay: SEARCHED.barangay })
        }
      >
        Search barangay
      </button>
    </>
  ),
}));

/* Facilities each test sets; empty keeps the pin counts reports only. */
const facilities = vi.hoisted((): { list: Facility[] } => ({ list: [] }));
vi.mock('../lib/facilities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/facilities')>()),
  get FACILITIES() {
    return facilities.list;
  },
}));

/* One facility of `kind`, pinned at `lng`. */
function facility(kind: FacilityKind, lng: number): Facility {
  return {
    kind,
    name: `${kind} ${lng}`,
    lng,
    lat: 10.6,
    barangay: 'Tacas',
    source: `osm:n${lng * 1000}`,
  };
}

const DAY = 24 * 60 * 60 * 1000;
let nextId = 0;

/* One API report; open, recent and located by default. */
function item(overrides: {
  lng?: number;
  located?: boolean;
  status?: string;
  severity?: string | null;
  daysAgo?: number;
}) {
  const id = `0b9a3f4e-8c1d-4e2a-9f6b-${String(nextId++).padStart(12, '0')}`;
  const at = new Date(
    Date.now() - (overrides.daysAgo ?? 0) * DAY,
  ).toISOString();
  return {
    id,
    status: overrides.status ?? 'pending',
    isProxy: false,
    incidentType: null,
    severity: overrides.severity ?? null,
    barangay: null,
    locationText: null,
    location:
      overrides.located === false
        ? null
        : { lng: overrides.lng ?? 122.2, lat: 10.6 },
    incidentAt: null,
    sourceChannel: 'messenger',
    parsedAutomatically: false,
    severityEstimated: false,
    parseConfidence: null,
    resident: { id, name: 'Andrian' },
    creator: null,
    victimCount: 0,
    firstMessage: null,
    cancelledByResident: false,
    createdAt: at,
    updatedAt: at,
  };
}

/* Waits until the map holds `expected` pins, then returns their sorted longitudes. */
async function pinsAfter(expected: number) {
  await waitFor(() =>
    expect(screen.queryAllByTestId('pin')).toHaveLength(expected),
  );
  return screen
    .getAllByTestId('pin')
    .map((pin) => Number(pin.dataset.lng))
    .sort();
}

/** Answers `?status=open` with `open` and the unfiltered feed with `all`, failing when `all` isn't given. */
function respondByStatus(open: unknown[], all?: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/triage/reports?status=open')
          ? new Response(JSON.stringify(open), { status: 200 })
          : all
            ? new Response(JSON.stringify(all), { status: 200 })
            : new Response('{}', { status: 500 }),
      ),
    ),
  );
}

afterEach(() => {
  flyTo.mockClear();
  fitBounds.mockClear();
  facilities.list = [];
});

describe('IncidentsMap', () => {
  /* Only the report with a location gets a pin. */
  it('pins each report that has a location', async () => {
    respondWith(200, [item({ lng: 122.1 }), item({ located: false })]);
    renderWithProviders(<IncidentsMap />);

    expect(await pinsAfter(1)).toEqual([122.1]);
  });

  /* Defaults: open reports from the last 7 days. */
  it('starts with open reports from the last 7 days', async () => {
    respondWith(200, [
      item({ lng: 122.1, status: 'dispatched' }),
      item({ lng: 122.2, status: 'resolved' }),
      item({ lng: 122.3, daysAgo: 8 }),
    ]);
    renderWithProviders(<IncidentsMap />);

    expect(await pinsAfter(1)).toEqual([122.1]);
  });

  /* The whole archive is too big to fetch while the filters only show open reports. */
  it('asks only for open reports with the default filters', async () => {
    respondByStatus([item({ lng: 122.1 })]);
    renderWithProviders(<IncidentsMap />);

    expect(await pinsAfter(1)).toEqual([122.1]);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  /* Picking a closed status needs every report. */
  it('fetches every report once a closed status is picked', async () => {
    const pending = item({ lng: 122.1 });
    respondByStatus(
      [pending],
      [pending, item({ lng: 122.2, status: 'resolved' })],
    );
    renderWithProviders(<IncidentsMap />);
    await pinsAfter(1);

    fireEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    const resolved = await screen.findByRole('option', { name: 'Resolved' });
    fireEvent.pointerDown(resolved);
    fireEvent.click(resolved);
    expect(await pinsAfter(2)).toEqual([122.1, 122.2]);
  });

  /* Picking a severity shows only its reports. */
  it('filters by severity', async () => {
    respondWith(200, [
      item({ lng: 122.1, severity: 'high' }),
      item({ lng: 122.2, severity: 'low' }),
    ]);
    renderWithProviders(<IncidentsMap />);
    await pinsAfter(2);

    /* Base UI needs pointerdown before click to select an option. */
    fireEvent.click(screen.getByRole('combobox', { name: 'Severity' }));
    const low = await screen.findByRole('option', { name: 'Low' });
    fireEvent.pointerDown(low);
    fireEvent.click(low);
    expect(await pinsAfter(1)).toEqual([122.2]);
  });

  /* A location link opens the map on its report, even one the default filters hide. */
  it('centers on the linked report and keeps its pin', async () => {
    const old = item({ lng: 122.3, status: 'resolved', daysAgo: 30 });
    respondWith(200, [item({ lng: 122.1 }), old]);
    renderWithProviders(<IncidentsMap focusId={old.id} />);

    expect(await pinsAfter(2)).toEqual([122.1, 122.3]);
    expect(flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [122.3, 10.6] }),
    );
  });

  /* A failed load shows the error and no pins. */
  it('offers a retry when the reports fail to load', async () => {
    respondWith(500);
    renderWithProviders(<IncidentsMap />);

    expect((await screen.findByRole('alert')).textContent).toContain(
      "Couldn't load reports",
    );
    expect(screen.queryAllByTestId('pin')).toHaveLength(0);
  });

  /* Halls start shown; each checkbox shows or hides its kind. */
  it('shows barangay halls by default and toggles facility kinds', async () => {
    facilities.list = [
      facility('barangay-hall', 121.1),
      facility('police', 121.2),
    ];
    respondWith(200, []);
    renderWithProviders(<IncidentsMap />);

    expect(await pinsAfter(1)).toEqual([121.1]);

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Police stations (1)' }),
    );
    expect(await pinsAfter(2)).toEqual([121.1, 121.2]);

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Barangay halls (1)' }),
    );
    expect(await pinsAfter(1)).toEqual([121.2]);
  });

  /* Kinds with no facilities get no checkbox. */
  it('lists only facility kinds that have facilities', async () => {
    facilities.list = [facility('barangay-hall', 121.1)];
    respondWith(200, []);
    renderWithProviders(<IncidentsMap />);

    await pinsAfter(1);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  /* A searched place gets a pin and the camera flies to it. */
  it('pins and flies to a searched place', async () => {
    respondWith(200, []);
    renderWithProviders(<IncidentsMap />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Search place' }),
    );

    expect(await pinsAfter(1)).toEqual([122.235]);
    expect(flyTo).toHaveBeenCalledWith({ center: [122.235, 10.64], zoom: 16 });
  });

  /* A searched barangay is outlined and framed, with no pin. */
  it('outlines and frames a searched barangay', async () => {
    respondWith(200, []);
    renderWithProviders(<IncidentsMap />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Search barangay' }),
    );

    expect(await screen.findByTestId('search-result')).toBeTruthy();
    expect(fitBounds).toHaveBeenCalledWith([122.22, 10.63, 122.24, 10.65], {
      padding: 40,
      maxZoom: 14,
    });
    expect(screen.queryAllByTestId('pin')).toHaveLength(0);
  });
});
