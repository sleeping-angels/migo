import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react';
import type {
  Barangay,
  PublicAdvisory,
  PublicAdvisoryPage,
} from '@repo/shared';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { geoQueries } from '@/features/geo';
import { broadcastQueries } from '../queries';
import { AdvisoriesPage } from './advisories-page';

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

const allMiagao: PublicAdvisory = {
  id: '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
  title: 'Gale warning',
  messageBody: 'Stay clear of the shore.',
  sentAt: new Date('2026-10-29T08:30:00.000Z'),
  targetBarangays: [],
};

const matY: PublicAdvisory = {
  id: '1b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
  title: 'Flood watch',
  messageBody: 'Watch the river level.',
  sentAt: new Date('2026-10-28T08:30:00.000Z'),
  targetBarangays: [{ id: barangays[0]!.id, name: barangays[0]!.name }],
};

function page(
  items: PublicAdvisory[],
  total = items.length,
): PublicAdvisoryPage {
  return { items, page: 1, pageSize: 10, total };
}

function renderPage(publicPage: PublicAdvisoryPage, filteredPage = publicPage) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(broadcastQueries.publicPage(1).queryKey, publicPage);
  queryClient.setQueryData(
    broadcastQueries.publicPage(1, barangays[0]!.id).queryKey,
    filteredPage,
  );
  queryClient.setQueryData(geoQueries.barangays().queryKey, barangays);
  return renderWithProviders(<AdvisoriesPage />, { queryClient });
}

describe('AdvisoriesPage', () => {
  it('lists published advisories with their targets and links', async () => {
    renderPage(page([allMiagao, matY], 11));

    expect(
      await screen.findAllByRole('link', { name: /Gale warning/ }),
    ).toHaveLength(1);
    expect(screen.getByText(/All of Miagao/)).toBeDefined();
    expect(screen.getByText(/Mat-y/)).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Gale warning' }).getAttribute('href'),
    ).toBe(`/advisories/${allMiagao.id}`);
  });

  it('filters the list by barangay', async () => {
    renderPage(page([allMiagao, matY]), page([matY]));

    await screen.findByText('Gale warning');
    const filter = screen.getByRole('combobox', {
      name: 'Filter advisories by barangay',
    });
    expect(filter.textContent).toContain('All barangays');

    fireEvent.click(filter);
    const option = await screen.findByRole('option', { name: 'Mat-y' });
    fireEvent.pointerDown(option);
    fireEvent.click(option);

    expect(await screen.findByText('Flood watch')).toBeDefined();
    expect(screen.queryByText('Gale warning')).toBeNull();
    expect(filter.textContent).toContain('Mat-y');
    expect(
      screen.getByText('Showing advisories for the selected barangay.'),
    ).toBeDefined();
  });

  it('pages through the advisories', async () => {
    const secondPage: PublicAdvisoryPage = {
      items: [
        {
          ...allMiagao,
          id: '2b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b',
          title: 'Road closure',
        },
      ],
      page: 2,
      pageSize: 10,
      total: 11,
    };
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(
      broadcastQueries.publicPage(1).queryKey,
      page([allMiagao, matY], 11),
    );
    queryClient.setQueryData(
      broadcastQueries.publicPage(2).queryKey,
      secondPage,
    );
    queryClient.setQueryData(geoQueries.barangays().queryKey, barangays);
    renderWithProviders(<AdvisoriesPage />, { queryClient });

    expect(await screen.findByText('1 of 2')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByText('Road closure')).toBeDefined();
    expect(screen.getByText('2 of 2')).toBeDefined();
  });

  it('says when there are no advisories', async () => {
    renderPage(page([]));

    expect(await screen.findByText('No advisories yet')).toBeDefined();
  });

  it('offers a retry when the API fails', async () => {
    respondWith(500, {});
    renderWithProviders(<AdvisoriesPage />);

    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });
});
