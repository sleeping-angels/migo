import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// MapLibre can't draw in jsdom; it fails the way it does without WebGL.
vi.mock('@/components/ui/map', () => ({
  Map: () => {
    throw new Error('Failed to initialize WebGL');
  },
  MapMarker: () => null,
  MarkerContent: () => null,
  MapControls: () => null,
  useMap: () => ({ map: null }),
}));
import { geoQueries } from '@/features/geo';
import { renderWithProviders, respondWith } from '@/testing/render';
import { intakeQueries } from '../queries';
import { ReportPage } from './report-page';

const post = () =>
  vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST');

/** The form's lists, already loaded and fresh, so only the POST fetches. */
function seeded() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(intakeQueries.incidentTypes().queryKey, []);
  queryClient.setQueryData(geoQueries.barangays().queryKey, []);
  return queryClient;
}

async function typeNumber(value: string) {
  fireEvent.change(await screen.findByLabelText(/Your mobile number/), {
    target: { value },
  });
}

describe('ReportPage', () => {
  it('requires a contact number before sending', async () => {
    respondWith(201, { trackingToken: 'tok' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    fireEvent.click(await screen.findByRole('button', { name: 'Send report' }));

    await screen.findByText('Enter a number responders can call you on');
    expect(post()).toBeUndefined();
  });

  it('rejects a number that isn’t a PH mobile', async () => {
    respondWith(201, { trackingToken: 'tok' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    await typeNumber('12345');
    fireEvent.click(await screen.findByRole('button', { name: 'Send report' }));

    await screen.findByText('Enter a mobile number like 09171234567');
    expect(post()).toBeUndefined();
  });

  it('sends the report and shows its tracking link', async () => {
    respondWith(201, { trackingToken: 'tok' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    await typeNumber('0917 123 4567');
    fireEvent.click(await screen.findByRole('button', { name: 'Send report' }));

    await screen.findByRole('heading', { name: 'Report sent' });
    expect(
      screen.getByRole('link', { name: /\/status\/tok$/ }).getAttribute('href'),
    ).toBe('/status/tok');
    // Same clipboard as ReportId: clicking the code copies it whole.
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy tracking code tok' }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('tok'));
    const [url, init] = post()!;
    expect(String(url)).toMatch(/\/intake\/web-reports$/);
    expect(JSON.parse(init!.body as string)).toEqual({
      contactNumber: '0917 123 4567',
      incidentTypeId: null,
      severity: null,
      barangayId: null,
      locationText: null,
      location: null,
      isProxy: null,
      anyoneHurt: null,
      victims: [],
    });
  });

  it('sends a report made for someone else', async () => {
    respondWith(201, { trackingToken: 'tok' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    await typeNumber('09171234567');
    fireEvent.click(screen.getByRole('button', { name: 'For someone else' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

    await screen.findByRole('heading', { name: 'Report sent' });
    expect(JSON.parse(post()![1]!.body as string)).toMatchObject({
      isProxy: true,
    });
  });

  it('still takes a report when the map can’t load', async () => {
    respondWith(201, { trackingToken: 'tok' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    await screen.findByText(/Map unavailable/);
    await typeNumber('09171234567');
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

    await screen.findByRole('heading', { name: 'Report sent' });
  });

  it('tells the resident to wait when rate limited', async () => {
    respondWith(429, { message: 'Too Many Requests' });
    renderWithProviders(<ReportPage />, { queryClient: seeded() });

    await typeNumber('09171234567');
    fireEvent.click(await screen.findByRole('button', { name: 'Send report' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Too many reports from your network/,
    );
  });
});
