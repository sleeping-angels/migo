import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/testing/render';
import { FacilityPopup } from './facility-popup';

/* The popup's body without MapLibre. */
vi.mock('@/components/ui/map', () => ({
  MarkerPopup: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const station = {
  kind: 'police' as const,
  name: 'Miagao Municipal Police Office',
  lng: 122.23,
  lat: 10.64,
  place: 'Baybay Sur',
  source: 'osm:w298340136',
};

describe('FacilityPopup', () => {
  /* Name, kind, barangay and a link to the OSM element. */
  it('shows the facility and its source', async () => {
    renderWithProviders(<FacilityPopup facility={station} />);

    expect((await screen.findByRole('heading')).textContent).toBe(station.name);
    expect(screen.getByText('Police station')).toBeTruthy();
    expect(screen.getByText('Baybay Sur')).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'View on OpenStreetMap' })
        .getAttribute('href'),
    ).toBe('https://www.openstreetmap.org/way/298340136');
  });

  /* A known number dials; an MDRRMO-listed facility has no OSM link. */
  it('shows a known contact number and no link for non-OSM sources', async () => {
    renderWithProviders(
      <FacilityPopup
        facility={{
          ...station,
          source: 'mdrrmo:1',
          contactNumber: '0917 123 4567',
        }}
      />,
    );

    expect(
      (await screen.findByRole('link', { name: /0917 123 4567/ })).getAttribute(
        'href',
      ),
    ).toMatch(/^tel:/);
    expect(
      screen.queryByRole('link', { name: 'View on OpenStreetMap' }),
    ).toBeNull();
  });
});
