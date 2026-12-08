import {
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useRouterState } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { parseIncidentsSearch } from '../lib/incidents-search';
import { IncidentsWorkspace } from './incidents-workspace';

// A loaded CI runner can take over the default 1000 ms to render the page.
configure({ asyncUtilTimeout: 3000 });

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const at = '2026-10-29T08:30:00.000Z';

// One feed item as the API sends it.
const item = {
  id,
  status: 'pending',
  isProxy: false,
  incidentType: { id, code: 'flood', name: 'Flood' },
  severity: 'moderate',
  barangay: { id, name: 'Tacas' },
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  severityEstimated: false,
  parseConfidence: null,
  resident: { id, name: 'Andrian' },
  creator: null,
  victimCount: 0,
  firstMessage: 'Gataas na baha diri',
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

// Shows the current query string, so a test can see what the page wrote to the URL.
function SearchProbe() {
  const search = useRouterState({ select: (s) => s.location.searchStr });
  return <output aria-label="URL search">{search}</output>;
}

// The workspace with its page and filters read from the URL, as the route does.
function FilteredByUrl() {
  const search = useRouterState({ select: (s) => s.location.search });
  const { page, type, severity, status, barangay, received } =
    parseIncidentsSearch(search);
  return (
    <IncidentsWorkspace
      page={page}
      filters={{ type, severity, status, barangay, received }}
    />
  );
}

// The incident types the Type filter offers.
const types = [
  { id, code: 'fire', name: 'Fire' },
  { id, code: 'flood', name: 'Flood' },
];

/**
 * Answers the feed with `reports`, or with what it returns for the request's
 * query, as a page or a list by the route asked; `total` is how many match in
 * all. The filters' reference lists get their own answers.
 */
function respondWithReports(
  reports: unknown[] | ((query: URLSearchParams) => unknown[]),
  total?: number,
) {
  const fetch = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://api.test');
    const found =
      typeof reports === 'function' ? reports(url.searchParams) : reports;
    let body: unknown = found;
    if (url.pathname.endsWith('/triage/reports/page')) {
      body = {
        items: found,
        page: Number(url.searchParams.get('page') ?? 1),
        pageSize: 25,
        total: total ?? found.length,
      };
    } else if (url.pathname.endsWith('/intake/incident-types')) {
      body = types;
    } else if (url.pathname.endsWith('/geo/barangays')) {
      body = [];
    }
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
  vi.stubGlobal('fetch', fetch);
  // The path and query of every request so far.
  return () =>
    fetch.mock.calls.map(([input]) => {
      const url = new URL(String(input), 'http://api.test');
      return url.pathname + url.search;
    });
}

// Opens the filter's list with its toggle button.
async function openFilter(filter: string) {
  const input = await screen.findByLabelText(filter);
  const [toggle] = within(input.parentElement!).getAllByRole('button');
  fireEvent.click(toggle!);
}

// Opens the filter's list and picks `option` from it.
async function pickFilter(filter: string, option: string) {
  await openFilter(filter);
  const item = await screen.findByRole('option', { name: option });
  // Base UI needs pointerdown before click to select an option.
  fireEvent.pointerDown(item);
  fireEvent.click(item);
}

const other = {
  ...item,
  id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
  incidentType: { id, code: 'fire', name: 'Fire' },
  severity: 'critical',
  barangay: { id, name: 'Baybay Sur' },
  resident: { id, name: 'Bea' },
  firstMessage: 'May sunog',
};

describe('IncidentsWorkspace', () => {
  it('lists reports as cards that open the quick view on the same route', async () => {
    respondWithReports([item]);
    renderWithProviders(<IncidentsWorkspace />, {
      path: '/dashboard/incidents',
    });
    expect(await screen.findByText('Gataas na baha diri')).toBeDefined();
    expect(screen.getByText('Andrian')).toBeDefined();
    expect(screen.getByText('Tacas')).toBeDefined();
    // Older than 5 minutes, so not marked New.
    expect(screen.queryByText('New')).toBeNull();
    expect(
      screen.getByRole('link', { name: /Flood/ }).getAttribute('href'),
    ).toBe(`/dashboard/incidents?report=${id}`);
  });

  it('marks a report the resident cancelled', async () => {
    respondWithReports([
      { ...item, status: 'invalid', cancelledByResident: true },
    ]);
    renderWithProviders(<IncidentsWorkspace />, {
      path: '/dashboard/incidents',
    });
    const badge = await screen.findByText('Cancelled');
    expect(badge.closest('[title]')?.getAttribute('title')).toBe(
      'Cancelled by the resident from chat',
    );
  });

  it('prompts to select a report before one is chosen', async () => {
    respondWithReports([item]);
    renderWithProviders(<IncidentsWorkspace />, {
      path: '/dashboard/incidents',
    });
    expect(
      await screen.findByText('Select a report to see its details'),
    ).toBeDefined();
  });

  it('offers a retry when the list fails', async () => {
    respondWith(500, {});
    renderWithProviders(<IncidentsWorkspace />, {
      path: '/dashboard/incidents',
    });
    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });

  it('switches to the table through ?view=table', async () => {
    respondWithReports([item]);
    renderWithProviders(
      <>
        <IncidentsWorkspace />
        <SearchProbe />
      </>,
      { path: '/dashboard/incidents' },
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Table' }));
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?view=table',
      ),
    );
  });

  it('lists a page of reports as table rows and sends the search to the API', async () => {
    const asked = respondWithReports([item, other]);
    renderWithProviders(<IncidentsWorkspace view="table" />, {
      path: '/dashboard/incidents',
    });
    expect(await screen.findByRole('table')).toBeDefined();
    expect(screen.getByText('Gataas na baha diri')).toBeDefined();
    expect(screen.getByText('May sunog')).toBeDefined();
    // On desktop the type opens the quick view, not the full page.
    expect(
      screen.getByRole('link', { name: /Flood/ }).getAttribute('href'),
    ).toBe(`/dashboard/incidents?report=${id}`);

    expect(asked()).toContain(
      '/triage/reports/page?sort=received&dir=desc&page=1',
    );

    fireEvent.change(screen.getByLabelText('Search incidents'), {
      target: { value: 'sunog' },
    });
    // Sent once typing pauses, not per keystroke.
    await waitFor(() =>
      expect(asked()).toContain(
        '/triage/reports/page?search=sunog&sort=received&dir=desc&page=1',
      ),
    );
  });

  it('sends the filters to the API', async () => {
    const asked = respondWithReports([other]);
    renderWithProviders(
      <IncidentsWorkspace view="table" filters={{ severity: 'critical' }} />,
      { path: '/dashboard/incidents' },
    );
    expect(await screen.findByText('May sunog')).toBeDefined();
    expect(asked()).toContain(
      '/triage/reports/page?sort=received&dir=desc&severity=critical&page=1',
    );
    // The button counts the filters that are set.
    expect(screen.getByRole('button', { name: 'Filter · 1' })).toBeDefined();
  });

  it('writes a picked filter to the URL', async () => {
    respondWithReports([item, other]);
    renderWithProviders(
      <>
        <IncidentsWorkspace view="table" />
        <SearchProbe />
      </>,
      { path: '/dashboard/incidents' },
    );
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    // Type offers the incident types from the reference list.
    await openFilter('Type');
    expect(await screen.findByRole('option', { name: 'Fire' })).toBeDefined();
    fireEvent.keyDown(screen.getByLabelText('Type'), { key: 'Escape' });
    await pickFilter('Status', 'Open');
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?status=open',
      ),
    );
  });

  it('offers to clear filters that hide every report', async () => {
    respondWithReports((query) =>
      query.get('status') === 'resolved' ? [] : [item],
    );
    renderWithProviders(<FilteredByUrl />, { path: '/dashboard/incidents' });
    await screen.findByText('Gataas na baha diri');
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    await pickFilter('Status', 'Resolved');
    expect(
      await screen.findByText('No reports match your filters'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Gataas na baha diri')).toBeDefined();
  });

  it('asks the API for the order in ?sort and ?dir', async () => {
    const asked = respondWithReports([item, other]);
    renderWithProviders(
      <IncidentsWorkspace view="table" sort="severity" dir="asc" />,
      { path: '/dashboard/incidents' },
    );
    await screen.findByRole('table');
    expect(asked()).toContain(
      '/triage/reports/page?sort=severity&dir=asc&page=1',
    );
    // Rows keep the order the API sent.
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]?.textContent).toContain('Flood');
    expect(rows[1]?.textContent).toContain('Fire');
  });

  it('pages the feed through ?page and says how many match', async () => {
    respondWithReports([item, other], 60);
    renderWithProviders(
      <>
        <FilteredByUrl />
        <SearchProbe />
      </>,
      { path: '/dashboard/incidents' },
    );
    expect(await screen.findByText('Showing 1–2 of 60 reports')).toBeDefined();
    expect(screen.getByText('Page 1 of 3')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Previous' }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe('?page=2'),
    );
    expect(await screen.findByText('Page 2 of 3')).toBeDefined();

    // A filter changes what matches, so it starts over at the first page.
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    await pickFilter('Status', 'Open');
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?status=open',
      ),
    );
  });

  it('hides the page buttons when everything fits on one page', async () => {
    respondWithReports([item]);
    renderWithProviders(<IncidentsWorkspace />, {
      path: '/dashboard/incidents',
    });
    expect(await screen.findByText('Showing 1–1 of 1 reports')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('opens the quick view when a table row is clicked', async () => {
    respondWithReports([item]);
    renderWithProviders(
      <>
        <IncidentsWorkspace view="table" />
        <SearchProbe />
      </>,
      { path: '/dashboard/incidents' },
    );
    fireEvent.click(await screen.findByText('Gataas na baha diri'));
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        `?report=${id}`,
      ),
    );
  });

  it('switches to the board through ?view=board', async () => {
    respondWithReports([item]);
    renderWithProviders(
      <>
        <IncidentsWorkspace />
        <SearchProbe />
      </>,
      { path: '/dashboard/incidents' },
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Board' }));
    await waitFor(() =>
      expect(screen.getByLabelText('URL search').textContent).toBe(
        '?view=board',
      ),
    );
  });

  it('puts every matching report under its status, without pages', async () => {
    const asked = respondWithReports([
      item,
      { ...other, status: 'dispatched' },
    ]);
    renderWithProviders(<IncidentsWorkspace view="board" />, {
      path: '/dashboard/incidents',
    });
    const pending = await screen.findByRole('region', {
      name: 'Pending reports',
    });
    const dispatched = screen.getByRole('region', {
      name: 'Dispatched reports',
    });
    const closed = screen.getByRole('region', { name: 'Closed reports' });
    expect(within(pending).getByText('Gataas na baha diri')).toBeDefined();
    expect(within(pending).getByText('1')).toBeDefined();
    expect(within(dispatched).getByText('May sunog')).toBeDefined();
    // An empty status still gets its column.
    expect(within(closed).getByText('0')).toBeDefined();
    expect(within(closed).getByText('No reports')).toBeDefined();
    // On desktop a card opens the quick view, not the full page.
    expect(within(pending).getByRole('link').getAttribute('href')).toBe(
      `/dashboard/incidents?report=${id}`,
    );

    // The board asks for the whole list, never a page.
    expect(asked()).toContain('/triage/reports?sort=received&dir=desc');
    expect(asked().some((url) => url.includes('/page'))).toBe(false);
    expect(screen.queryByText(/^Showing/)).toBeNull();
  });

  it('opens the quick view in a sheet over the board', async () => {
    // The board and the quick view both fetch.
    respondWithReports([item]);
    renderWithProviders(<IncidentsWorkspace view="board" selectedId={id} />, {
      path: '/dashboard/incidents',
    });
    await screen.findByRole('region', { name: 'Pending reports' });
    expect(screen.getByRole('dialog', { name: 'Quick view' })).toBeDefined();
  });

  it('lets cards drag unless their report is closed or invalid', async () => {
    respondWithReports([item, { ...other, status: 'closed' }]);
    renderWithProviders(<IncidentsWorkspace view="board" />, {
      path: '/dashboard/incidents',
    });
    const pending = await screen.findByRole('region', {
      name: 'Pending reports',
    });
    const closed = screen.getByRole('region', { name: 'Closed reports' });
    const card = within(pending).getByRole('link');
    expect(card.getAttribute('aria-roledescription')).toBe('draggable card');
    expect(card.getAttribute('aria-disabled')).toBe('false');
    // A closed card is a plain link to its quick view, not a disabled one.
    const closedCard = within(closed).getByRole('link');
    expect(closedCard.hasAttribute('aria-disabled')).toBe(false);
    expect(closedCard.hasAttribute('aria-roledescription')).toBe(false);
  });

  it('shows the table alone until a report is picked, then the sheet', async () => {
    respondWithReports([item]);
    const { unmount } = renderWithProviders(
      <IncidentsWorkspace view="table" />,
      { path: '/dashboard/incidents' },
    );
    await screen.findByRole('table');
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();
    unmount();

    // The list and the quick view both fetch.
    respondWithReports([item]);
    renderWithProviders(<IncidentsWorkspace view="table" selectedId={id} />, {
      path: '/dashboard/incidents',
    });
    await screen.findByRole('table');
    expect(screen.getByRole('dialog', { name: 'Quick view' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Details' })).toBeDefined();
  });
});
