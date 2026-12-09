import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { geoQueries } from '@/features/geo';
import { intakeQueries } from '@/features/intake';
import { getBroadcastDetailRefetchInterval } from '../queries';
import { BroadcastDetailContent } from './broadcast-detail-page';

vi.mock('@/components/map', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui/map', () => ({
  MapMarker: () => null,
  MarkerContent: () => null,
  MapControls: () => null,
  useMap: () => ({ map: null }),
}));

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';

const advisory = {
  id,
  kind: 'advisory',
  title: 'Gale warning',
  messageBody: 'Stay clear of the shore.',
  isPublished: true,
  sentAt: '2026-10-29T08:30:00.000Z',
  respondBy: null,
  options: [],
  responses: [],
  createdBy: { id: 'responder-1', name: 'Maria Santos' },
  target: {
    barangays: [
      {
        id: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        name: 'Baybay Norte',
      },
    ],
    hazards: ['storm_surge'],
    landTypes: ['coastal'],
  },
  deliveries: [
    {
      id: 'e237cfe4-c57f-4ad0-9c3e-179ca1a646b6',
      resident: {
        id: 'e5db072e-d874-488f-937a-a1cd6f8b05f8',
        name: 'Juan Dela Cruz',
      },
      barangay: {
        id: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        name: 'Baybay Norte',
      },
      channel: 'messenger',
      status: 'sent',
      sentAt: '2026-10-29T08:30:00.000Z',
    },
    {
      id: '5aa6eeb1-2460-4d06-bc99-3b3d06839a2f',
      resident: {
        id: 'aa5ac2e9-949f-43d6-a247-3b626a0de985',
        name: 'Maria Reyes',
      },
      barangay: null,
      channel: 'messenger',
      status: 'failed',
      sentAt: null,
    },
  ],
  deliveryCounts: { queued: 0, sent: 1, failed: 1, outside_window: 0 },
};

describe('BroadcastDetailPage', () => {
  it('refreshes survey details until their respond-by time', () => {
    const now = Date.parse('2026-10-29T08:30:00.000Z');
    expect(
      getBroadcastDetailRefetchInterval(
        {
          kind: 'survey',
          respondBy: new Date('2026-10-29T08:31:00.000Z'),
        },
        now,
      ),
    ).toBe(15_000);
    expect(
      getBroadcastDetailRefetchInterval(
        {
          kind: 'survey',
          respondBy: new Date('2026-10-29T08:29:00.000Z'),
        },
        now,
      ),
    ).toBe(false);
    expect(
      getBroadcastDetailRefetchInterval(
        {
          kind: 'advisory',
          respondBy: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it('shows the advisory and its delivery outcomes', async () => {
    respondWith(200, advisory);
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(
      await screen.findByRole('heading', { name: 'Gale warning' }),
    ).toBeDefined();
    expect(screen.getByText('Stay clear of the shore.')).toBeDefined();
    expect(screen.getByText(/Sent by Maria Santos/)).toBeDefined();
    expect(screen.getByText('Storm surge')).toBeDefined();
    expect(screen.getByText('Coastal')).toBeDefined();
    expect(screen.getAllByText('Baybay Norte')).toHaveLength(2);
    expect(screen.getByText('Total deliveries')).toBeDefined();
    expect(screen.getByText('2')).toBeDefined();
    expect(screen.getByText('Juan Dela Cruz')).toBeDefined();
    expect(screen.getByText('Maria Reyes')).toBeDefined();
    expect(screen.getByText('Outside messaging window')).toBeDefined();
  });

  it('shows the response count for each survey answer option', async () => {
    const surveyDetails = {
      ...advisory,
      kind: 'survey',
      title: null,
      messageBody: 'Are you safe?',
      respondBy: '2026-10-30T08:30:00.000Z',
      options: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          label: 'Safe',
          responseCount: 1,
        },
        {
          id: '00000000-0000-4000-8000-000000000002',
          label: 'Need help',
          responseCount: 0,
        },
      ],
      responses: [
        {
          id: '00000000-0000-4000-8000-000000000003',
          resident: {
            id: 'e5db072e-d874-488f-937a-a1cd6f8b05f8',
            name: 'Juan Dela Cruz',
          },
          selectedOptionId: '00000000-0000-4000-8000-000000000001',
          respondedAt: '2026-10-29T08:35:00.000Z',
          escalatedReportId: null,
        },
      ],
      deliveries: [
        ...advisory.deliveries,
        {
          ...advisory.deliveries[0],
          id: 'bb45a95f-f7d4-48b3-a49b-5ae2e8cc07db',
          resident: {
            id: '1c983d81-5d1b-40c3-8db0-5ebc3e3a657a',
            name: 'Rosa Cruz',
          },
        },
      ],
    };
    const fetchMock = vi.fn(
      (input: RequestInfo | URL, request?: RequestInit) => {
        const isEscalation = request?.method === 'POST';
        return Promise.resolve(
          new Response(
            JSON.stringify(
              isEscalation
                ? { id: 'd83c4e94-6ab5-4e2e-8e17-d04fe74f37dc' }
                : surveyDetails,
            ),
            { status: isEscalation ? 201 : 200 },
          ),
        );
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
      },
    });
    queryClient.setQueryData(intakeQueries.incidentTypes().queryKey, []);
    queryClient.setQueryData(geoQueries.barangays().queryKey, [
      {
        id: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        name: 'Baybay Norte',
        centroid: { lng: 122.23, lat: 10.64 },
        boundary: null,
        isCoastal: true,
        isUpland: false,
        hazards: ['storm_surge'],
      },
    ]);
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />, {
      queryClient,
    });

    expect(await screen.findByText('Survey responses')).toBeDefined();
    expect(screen.getByText(/1 response/)).toBeDefined();
    expect(screen.getAllByText('Safe')).toHaveLength(2);
    expect(screen.getByText('Need help')).toBeDefined();
    expect(
      await screen.findByText('Residents without a response'),
    ).toBeDefined();
    expect(screen.getAllByText('Rosa Cruz')).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Escalate to report' }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Escalate to report' }));
    expect(
      await screen.findByRole('heading', { name: 'New report' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Create report' })).toBeDefined();
    expect(
      fetchMock.mock.calls.some(([, request]) => request?.method === 'POST'),
    ).toBe(false);
    fireEvent.change(screen.getByRole('slider', { hidden: true }), {
      target: { value: 2 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));
    await waitFor(() => {
      const request = fetchMock.mock.calls.find(
        ([, init]) => init?.method === 'POST',
      );
      expect(request).toBeDefined();
      expect(String(request?.[0])).toContain(
        `/broadcasts/${id}/responses/00000000-0000-4000-8000-000000000003/escalate`,
      );
      expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({
        severity: 'high',
        barangayId: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        locationText: 'Baybay Norte',
      });
      expect(
        Date.parse(
          (
            JSON.parse(String(request?.[1]?.body)) as {
              incidentAt: string;
            }
          ).incidentAt,
        ),
      ).toBe(Date.parse('2026-10-29T08:35:00.000Z'));
    });
  });

  it('searches deliveries by resident name', async () => {
    respondWith(200, advisory);
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    await screen.findByText('Juan Dela Cruz');
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Search deliveries by resident' }),
      { target: { value: 'maria' } },
    );

    expect(screen.getByText('Maria Reyes')).toBeDefined();
    expect(screen.queryByText('Juan Dela Cruz')).toBeNull();
  });

  it('shows at most 10 residents per page and resets pagination when searching', async () => {
    const deliveries = Array.from({ length: 11 }, (_, index) => ({
      ...advisory.deliveries[0],
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      resident: {
        id: `00000000-0000-4000-8000-${String(index + 101).padStart(12, '0')}`,
        name: `Resident ${index + 1}`,
      },
    }));
    respondWith(200, { ...advisory, deliveries });
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(await screen.findByText('Resident 1')).toBeDefined();
    expect(screen.getByText('Resident 10')).toBeDefined();
    expect(screen.queryByText('Resident 11')).toBeNull();
    expect(screen.getByText('Showing 1–10 of 11 residents')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Resident 11')).toBeDefined();
    expect(screen.queryByText('Resident 1')).toBeNull();

    fireEvent.change(
      screen.getByRole('textbox', { name: 'Search deliveries by resident' }),
      { target: { value: 'resident 11' } },
    );

    expect(screen.getByText('Resident 11')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull();
  });

  it('filters deliveries by status', async () => {
    respondWith(200, advisory);
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    await screen.findByText('Juan Dela Cruz');
    fireEvent.click(
      screen.getByRole('combobox', {
        name: 'Filter deliveries by status',
      }),
    );
    const failed = await screen.findByRole('option', { name: 'Failed' });
    fireEvent.pointerDown(failed);
    fireEvent.click(failed);

    expect(screen.getByText('Maria Reyes')).toBeDefined();
    expect(screen.queryByText('Juan Dela Cruz')).toBeNull();
  });

  it('hides the publish controls for surveys', async () => {
    respondWith(200, { ...advisory, kind: 'survey', title: null });
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(
      await screen.findByRole('heading', { name: 'Survey' }),
    ).toBeDefined();
    expect(screen.queryByText('Published')).toBeNull();
    expect(screen.queryByText('Not published')).toBeNull();
    expect(screen.queryByRole('button', { name: /publish/i })).toBeNull();
  });

  it('offers a link back when the advisory does not exist', async () => {
    respondWith(404, { message: 'Broadcast not found' });
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(
      await screen.findByText("This broadcast doesn't exist."),
    ).toBeDefined();
    expect(
      screen
        .getByRole('button', { name: 'Back to broadcasts' })
        .getAttribute('href'),
    ).toBe('/dashboard/broadcasts');
  });

  it('offers a retry when the API fails', async () => {
    respondWith(500, {});
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });

  it('unpublishes an advisory and shows the new state', async () => {
    let isPublished = true;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, options?: RequestInit) => {
        if (options?.method === 'PATCH') isPublished = false;
        return Promise.resolve(
          new Response(JSON.stringify({ ...advisory, isPublished }), {
            status: 200,
          }),
        );
      }),
    );
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    await screen.findByRole('heading', { name: 'Gale warning' });
    expect(screen.getByText('Published')).toBeDefined();
    fireEvent.click(
      screen.getByRole('button', { name: 'Unpublish from public site' }),
    );

    expect(await screen.findByText('Not published')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Publish on public site' }),
    ).toBeDefined();
  });
});
