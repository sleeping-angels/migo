import { defaultOfficeInfo } from '@repo/shared';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { OfficeInfoPage } from './office-info-page';

/* A fake map: each marker renders its position. */
vi.mock('@/components/map', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui/map', () => ({
  MapMarker: ({
    longitude,
    latitude,
  }: {
    longitude: number;
    latitude: number;
  }) => <span data-testid="pin" data-lng={longitude} data-lat={latitude} />,
  MarkerContent: () => null,
  MapControls: () => null,
}));

describe('OfficeInfoPage', () => {
  it('shows the office details the API returns', async () => {
    respondWith(200, {
      ...defaultOfficeInfo,
      address: 'New Municipal Hall, Miagao, Iloilo',
      phones: ['(033) 337-6249', '0966 243 0331'],
      facebook: 'https://www.facebook.com/MDRRMOMiagao/',
      staff: [{ role: 'Volunteers', name: null }],
    });
    renderWithProviders(<OfficeInfoPage />);

    expect(
      await screen.findByText('New Municipal Hall, Miagao, Iloilo'),
    ).toBeDefined();
    expect(
      screen.getByRole('link', { name: '0966 243 0331' }).getAttribute('href'),
    ).toBe('tel:09662430331');
    expect(
      screen.getByRole('link', { name: 'facebook.com/MDRRMOMiagao' }),
    ).toBeDefined();
    expect(screen.getByText('Volunteers')).toBeDefined();
  });

  it('pins the office where its info says', async () => {
    respondWith(200, {
      ...defaultOfficeInfo,
      location: { lng: 122.235, lat: 10.641 },
    });
    renderWithProviders(<OfficeInfoPage />);

    await waitFor(() =>
      expect(screen.getByTestId('pin').dataset).toMatchObject({
        lng: '122.235',
        lat: '10.641',
      }),
    );
  });

  it('keeps showing the defaults when the API fails', async () => {
    respondWith(500);
    renderWithProviders(<OfficeInfoPage />);

    expect(await screen.findByText(defaultOfficeInfo.address)).toBeDefined();
  });
});
