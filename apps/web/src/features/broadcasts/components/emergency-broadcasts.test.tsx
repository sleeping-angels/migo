import { QueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/testing/render';
import { geoQueries } from '@/features/geo';
import { parseBroadcastsSearch } from '../lib/broadcasts-search';
import { broadcastQueries } from '../queries';
import { EmergencyBroadcasts } from './emergency-broadcasts';

/* MapLibre can't draw in jsdom. */
vi.mock('@/components/map', () => ({ Map: () => null }));
vi.mock('@/features/geo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/geo')>();
  return {
    ...actual,
    BarangayMap: ({
      barangays,
      onBarangayClick,
    }: {
      barangays: { id: string; name: string }[];
      onBarangayClick: (barangay: { id: string; name: string }) => void;
    }) => (
      <div>
        {barangays.map((barangay) => (
          <button
            key={barangay.id}
            type="button"
            onClick={() => onBarangayClick(barangay)}
          >
            Select {barangay.name}
          </button>
        ))}
      </div>
    ),
  };
});

import type { Barangay, BroadcastListItem } from '@repo/shared';

const barangays: Barangay[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Mat-y',
    centroid: { lng: 122.23, lat: 10.64 },
    boundary: null,
    isCoastal: true,
    isUpland: false,
    hazards: ['flood'],
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'Tacas',
    centroid: { lng: 122.23, lat: 10.64 },
    boundary: null,
    isCoastal: false,
    isUpland: true,
    hazards: ['landslide'],
  },
];

// Shows the current query string, decoded, so a test can see what the page wrote to the URL.
function SearchProbe() {
  const search = useRouterState({ select: (s) => s.location.searchStr });
  return <output aria-label="URL search">{decodeURIComponent(search)}</output>;
}

// The page with the list's search, filters, sort and page read from the URL, as the route does.
function BroadcastsFromUrl() {
  const search = useRouterState({ select: (s) => s.location.search });
  return <EmergencyBroadcasts params={parseBroadcastsSearch(search)} />;
}

// The first page's query with nothing set, as the list asks for it.
const firstPageQuery = { page: 1, search: '', sort: 'sent.desc' } as const;

/** Answers the broadcast list with `items`, and returns the path and query of every list request so far. */
function respondWithBroadcasts(items: unknown[]) {
  const fetch = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(() =>
    Promise.resolve(
      new Response(JSON.stringify({ items, page: 1, total: items.length })),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  return () =>
    fetch.mock.calls
      .map(([input]) => new URL(String(input), 'http://api.test'))
      .filter((url) => url.pathname.endsWith('/broadcasts'))
      .map((url) => url.pathname + url.search);
}

// Opens the filter's list, opening the Filter popover first if it is closed, and picks `option`.
async function pickFilter(filter: string, option: string) {
  if (!screen.queryByRole('combobox', { name: filter })) {
    fireEvent.click(await screen.findByRole('button', { name: /^Filter/ }));
  }
  fireEvent.click(await screen.findByRole('combobox', { name: filter }));
  const item = await screen.findByRole('option', { name: option });
  // Base UI needs pointerdown before click to select an option.
  fireEvent.pointerDown(item);
  fireEvent.click(item);
}

function renderWorkspace(search = '') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const firstPage: BroadcastListItem[] = [
    {
      id: '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
      kind: 'advisory',
      title: null,
      isPublished: true,
      messageBody:
        'Residents in high-risk zones are advised to prepare for possible evacuation.',
      sentAt: new Date('2026-09-03T06:09:00.000Z'),
      createdBy: { id: 'responder-1', name: 'Another Lloyd Magana' },
      deliveries: { queued: 0, sent: 12, failed: 2, outside_window: 0 },
      target: {
        barangays: [{ id: barangays[0]!.id, name: barangays[0]!.name }],
        hazards: ['flood'],
        landTypes: ['coastal'],
      },
    },
    {
      id: '1b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
      kind: 'advisory',
      title: null,
      isPublished: true,
      messageBody:
        'Road monitoring in progress. Expect rerouting along main thoroughfares.',
      sentAt: new Date('2026-04-04T04:58:00.000Z'),
      createdBy: { id: 'responder-2', name: 'Response team assigned' },
      deliveries: { queued: 0, sent: 0, failed: 0, outside_window: 0 },
      target: { barangays: [], hazards: [], landTypes: [] },
    },
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `3b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6${index}`,
      kind: 'advisory' as const,
      title: `Broadcast ${index + 3}`,
      isPublished: true,
      messageBody: `Message ${index + 3}`,
      sentAt: new Date('2026-04-03T04:58:00.000Z'),
      createdBy: { id: 'responder-2', name: 'Response team assigned' },
      deliveries: { queued: 0, sent: 0, failed: 0, outside_window: 0 },
      target: { barangays: [], hazards: [], landTypes: [] },
    })),
  ];
  queryClient.setQueryData(broadcastQueries.page(firstPageQuery).queryKey, {
    items: firstPage,
    page: 1,
    total: 6,
  });
  queryClient.setQueryData(
    broadcastQueries.page({ ...firstPageQuery, page: 2 }).queryKey,
    {
      items: [
        {
          id: '4b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
          kind: 'survey',
          title: 'Broadcast 6',
          messageBody: 'Message 6',
          isPublished: true,
          sentAt: new Date('2026-04-02T04:58:00.000Z'),
          createdBy: { id: 'responder-2', name: 'Response team assigned' },
          deliveries: { queued: 1, sent: 0, failed: 0, outside_window: 0 },
          target: { barangays: [], hazards: [], landTypes: [] },
        },
      ],
      page: 2,
      total: 6,
    },
  );
  queryClient.setQueryData(geoQueries.barangays().queryKey, barangays);

  return renderWithProviders(
    <>
      <BroadcastsFromUrl />
      <SearchProbe />
    </>,
    { path: '/dashboard/broadcasts', search, queryClient },
  );
}

describe('EmergencyBroadcasts', () => {
  it('lists broadcasts with their kind, target, and delivery counts', async () => {
    renderWorkspace();

    expect(
      await screen.findByText(/Residents in high-risk zones/),
    ).toBeDefined();
    expect(
      await screen.findByText(/Road monitoring in progress/),
    ).toBeDefined();
    expect(screen.getAllByText('Advisory').length).toBeGreaterThan(0);
    expect(screen.getByText(/^Mat-y · Flood · Coastal · by /)).toBeDefined();
    expect(screen.getByText('12 sent · 2 failed')).toBeDefined();
  });

  it('searches broadcasts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: '1b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
                  kind: 'advisory',
                  title: null,
                  messageBody:
                    'Road monitoring in progress. Expect rerouting along main thoroughfares.',
                  isPublished: true,
                  sentAt: '2026-04-04T04:58:00.000Z',
                  createdBy: {
                    id: 'responder-2',
                    name: 'Response team assigned',
                  },
                  deliveries: {
                    queued: 0,
                    sent: 0,
                    failed: 0,
                    outside_window: 0,
                  },
                  target: { barangays: [], hazards: [], landTypes: [] },
                },
              ],
              page: 1,
              total: 1,
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    fireEvent.change(screen.getByLabelText('Search broadcasts'), {
      target: { value: ' Road monitoring ' },
    });

    // Written once typing pauses, trimmed, and kept in the URL.
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?search=Road+monitoring',
      ),
    );
    expect(
      await screen.findByText(/Road monitoring in progress/),
    ).toBeDefined();
    expect(screen.queryByText(/Residents in high-risk zones/)).toBeNull();
  });

  it('fills the search box from the URL', async () => {
    respondWithBroadcasts([]);
    renderWorkspace('?search=baha');

    expect(
      ((await screen.findByLabelText('Search broadcasts')) as HTMLInputElement)
        .value,
    ).toBe('baha');
  });

  it("sends the URL's filters and order to the API", async () => {
    const asked = respondWithBroadcasts([]);
    renderWorkspace(
      `?kind=survey&hazard=flood&hazard=landslide&barangay=${barangays[0]!.id}&sent=7d&sort=title.asc`,
    );

    await waitFor(() =>
      expect(asked()).toContain(
        `/broadcasts?page=1&sort=title.asc&kind=survey&hazard=flood&hazard=landslide&barangay=${barangays[0]!.id}&sent=7d`,
      ),
    );
    expect(
      screen.getByRole('combobox', { name: 'Sort' }).textContent,
    ).toContain('Title A–Z');
    // The button counts the filters that are set; each picker its picks.
    fireEvent.click(screen.getByRole('button', { name: 'Filter · 4' }));
    expect(
      (await screen.findByRole('combobox', { name: 'Hazard' })).textContent,
    ).toBe('Hazard: 2 selected');
    expect(
      (await screen.findByRole('combobox', { name: 'Barangay' })).textContent,
    ).toBe('Barangay: Mat-y');
  });

  it('writes filter picks to the URL and offers to clear filters that hide every broadcast', async () => {
    respondWithBroadcasts([]);
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    await pickFilter('Kind', 'Survey');

    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?kind=["survey"]',
      ),
    );
    expect(
      await screen.findByText('No broadcasts match your filters'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(''),
    );
    // The first page is cached, so it shows again at once.
    expect(
      await screen.findByText(/Residents in high-risk zones/),
    ).toBeDefined();
  });

  it('shows five broadcasts per page and navigates to the remaining broadcasts', async () => {
    renderWorkspace();

    expect(await screen.findByText('1 of 2')).toBeDefined();
    expect(screen.queryByText('Broadcast 6')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByText('Broadcast 6')).toBeDefined();
    expect(screen.getByLabelText('URL search').textContent).toBe('?page=2');
    expect(screen.getByText('2 of 2')).toBeDefined();
    expect(screen.queryByText(/Residents in high-risk zones/)).toBeNull();
  });
  it('fills the title and message from a quick template', async () => {
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Immediate Evacuation Order',
      }),
    );

    const titleInput = screen.getByLabelText('Title') as HTMLInputElement;
    expect(titleInput.value).toBe('Immediate Evacuation Order');
    const messageInput = screen.getByLabelText(
      'Message',
    ) as HTMLTextAreaElement;
    expect(messageInput.value).toMatch(/^Evacuate now/);
  });

  it('fills the question, options and respond-by time from a survey template', async () => {
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);
    fireEvent.click(screen.getByRole('tab', { name: 'Check-in survey' }));

    fireEvent.click(screen.getByRole('button', { name: 'Evacuation status' }));

    const question = screen.getByLabelText('Question') as HTMLTextAreaElement;
    expect(question.value).toBe('Where is your household staying right now?');
    expect(
      (screen.getByLabelText('Answer option 2') as HTMLInputElement).value,
    ).toBe('Evacuation center');
    expect(screen.getByLabelText('Answer option 4')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Send survey' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('selects all barangays by default and lets responders target individual barangays', async () => {
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    expect(screen.getByText('All 2 barangays targeted')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Select Mat-y' }));
    expect(screen.getByText('1 of 2 barangays targeted')).toBeDefined();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Whole municipality' }),
    );
    expect(screen.getByText('All 2 barangays targeted')).toBeDefined();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Whole municipality' }),
    );
    expect(screen.getByText('No barangays match these targets')).toBeDefined();
  });

  it('estimates reach for the current target and updates it as the target changes', async () => {
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, request?: RequestInit) => {
        const target = JSON.parse(String(request?.body)) as {
          targetBarangayIds: string[];
        };
        const reach = target.targetBarangayIds.length
          ? { reachable: 1, outsideWindow: 4, unreachable: 2 }
          : { reachable: 12, outsideWindow: 30, unreachable: 5 };
        return Promise.resolve(
          new Response(JSON.stringify(reach), { status: 200 }),
        );
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    renderWorkspace();

    expect(
      await screen.findByText(
        'Reaches 12 residents now · 30 outside the 24-hour Messenger window · 5 never messaged the Page',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Select Tacas' }));

    expect(
      await screen.findByText(
        'Reaches 1 resident now · 4 outside the 24-hour Messenger window · 2 never messaged the Page',
      ),
    ).toBeDefined();
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/broadcasts\/reach$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          targetBarangayIds: [barangays[0]!.id],
          targetHazards: [],
          targetLandTypes: [],
        }),
      }),
    );
  });

  it('sends an empty barangay target for the whole municipality', async () => {
    const sentAt = '2026-10-29T08:30:00.000Z';
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, request?: RequestInit) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              request?.method === 'POST'
                ? {
                    id: '2b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
                    kind: 'advisory',
                    title: 'Municipality update',
                    messageBody: 'Stay informed.',
                    isPublished: true,
                    sentAt,
                    createdBy: { id: 'responder-1', name: 'Maria Santos' },
                    deliveries: {
                      queued: 0,
                      sent: 1,
                      failed: 0,
                      outside_window: 0,
                    },
                  }
                : String(input).includes('/geo/barangays')
                  ? barangays
                  : { items: [], page: 1, total: 0 },
            ),
            { status: request?.method === 'POST' ? 201 : 200 },
          ),
        ),
      ),
    );
    renderWorkspace();

    await screen.findByText(/Residents in high-risk zones/);
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Municipality update' },
    });
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Stay informed.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await screen.findByText('Advisory saved. 1 sent.');
    const [, request] = vi
      .mocked(fetch)
      .mock.calls.find(
        ([url, options]) =>
          options?.method === 'POST' && !String(url).endsWith('/reach'),
      )!;
    expect(JSON.parse(String(request?.body))).toEqual({
      title: 'Municipality update',
      message: 'Stay informed.',
      targetBarangayIds: [],
      targetHazards: [],
      targetLandTypes: [],
      isPublished: true,
    });
  });

  it('creates a check-in survey with quick replies and a respond-by time', async () => {
    const sentAt = '2026-10-29T08:30:00.000Z';
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, request?: RequestInit) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              request?.method === 'POST'
                ? {
                    id: '2b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
                    kind: 'survey',
                    title: null,
                    messageBody: 'Are you safe?',
                    isPublished: false,
                    sentAt,
                    createdBy: { id: 'responder-1', name: 'Maria Santos' },
                    deliveries: {
                      queued: 0,
                      sent: 1,
                      failed: 0,
                      outside_window: 0,
                    },
                  }
                : String(input).includes('/geo/barangays')
                  ? barangays
                  : { items: [], page: 1, total: 0 },
            ),
            { status: request?.method === 'POST' ? 201 : 200 },
          ),
        ),
      ),
    );
    renderWorkspace();

    await screen.findByText(/Residents in high-risk zones/);
    expect(
      screen.getByRole('tablist', { name: 'Broadcast type' }),
    ).toBeDefined();
    expect(screen.getByLabelText('Title')).toBeDefined();
    expect(screen.queryByLabelText('Question')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Check-in survey' }));
    expect(screen.getByLabelText('Question')).toBeDefined();
    expect(screen.getByLabelText('Question')).toHaveProperty('maxLength', 1500);
    expect(screen.getByLabelText('Respond by')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Respond by date' }),
    ).toBeDefined();
    expect(screen.getByLabelText('Respond by time').tagName).toBe('BUTTON');
    // The advisory panel unmounts once its exit animation ends.
    await waitFor(() => expect(screen.queryByLabelText('Title')).toBeNull());
    fireEvent.change(screen.getByLabelText('Question'), {
      target: { value: 'Are you safe?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send survey' }));

    expect(await screen.findByText('Survey sent. 1 sent.')).toBeDefined();
    const [url, request] = vi
      .mocked(fetch)
      .mock.calls.find(
        ([url, options]) =>
          options?.method === 'POST' && !String(url).endsWith('/reach'),
      )!;
    expect(url).toContain('/broadcasts/surveys');
    expect(JSON.parse(String(request?.body))).toMatchObject({
      question: 'Are you safe?',
      options: ['Safe', 'Need help'],
      targetBarangayIds: [],
      targetHazards: [],
      targetLandTypes: [],
    });
    expect(
      new Date(
        (JSON.parse(String(request?.body)) as { respondBy: string }).respondBy,
      ).getTime(),
    ).toBeGreaterThan(Date.now());
  });

  it('intersects filter groups and matches any selected value within each group', async () => {
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    fireEvent.click(screen.getByRole('button', { name: 'Flood' }));
    expect(screen.getByText('1 of 2 barangays targeted')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Landslide' }));
    expect(screen.getByText('All 2 barangays targeted')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Coastal' }));
    expect(screen.getByText('1 of 2 barangays targeted')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Upland' }));
    expect(screen.getByText('All 2 barangays targeted')).toBeDefined();
  });

  it('sends the selected barangays, hazards, and land types with actual delivery results', async () => {
    const sentAt = '2026-10-29T08:30:00.000Z';
    const sentBroadcast = {
      id: '2b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
      kind: 'advisory',
      title: 'Gale warning',
      messageBody: 'Stay clear of the shore.',
      isPublished: true,
      sentAt,
      createdBy: { id: 'responder-1', name: 'Maria Santos' },
      deliveries: { queued: 0, sent: 1, failed: 1, outside_window: 2 },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, request?: RequestInit) => {
        const path = String(input);
        const body =
          request?.method === 'POST'
            ? sentBroadcast
            : path.includes('/geo/barangays')
              ? barangays
              : { items: [], page: 1, total: 0 };
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status: request?.method === 'POST' ? 201 : 200,
          }),
        );
      }),
    );
    renderWorkspace();

    await screen.findByText(/Residents in high-risk zones/);
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Gale warning' },
    });
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Stay clear of the shore.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Select Tacas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Flood' }));
    fireEvent.click(screen.getByRole('button', { name: 'Coastal' }));
    expect(screen.getByText('1 of 2 barangays targeted')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      await screen.findByText(
        'Advisory saved. 1 sent · 1 failed · 2 outside window.',
      ),
    ).toBeDefined();
    const [url, request] = vi
      .mocked(fetch)
      .mock.calls.find(
        ([url, options]) =>
          options?.method === 'POST' && !String(url).endsWith('/reach'),
      )!;
    expect(url).toContain('/broadcasts/advisories');
    expect(JSON.parse(String(request?.body))).toEqual({
      title: 'Gale warning',
      message: 'Stay clear of the shore.',
      targetBarangayIds: [barangays[0]!.id],
      targetHazards: ['flood'],
      targetLandTypes: ['coastal'],
      isPublished: true,
    });
  });

  it('unchecks publishing for an advisory that should stay off the public site', async () => {
    renderWorkspace();
    await screen.findByText(/Residents in high-risk zones/);

    const publish = screen.getByRole('checkbox', {
      name: 'Publish on the public site',
    });
    expect(publish.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(publish);

    expect(publish.getAttribute('aria-checked')).toBe('false');
  });
});
