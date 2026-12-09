import { defaultOfficeInfo } from '@repo/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { OfficeInfoEditorPage } from './office-info-editor-page';

/* A fake map whose "my location" button pins a fixed spot. */
vi.mock('@/components/map', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui/map', () => ({
  MapMarker: () => null,
  MarkerContent: () => null,
  MapControls: ({
    onLocate,
  }: {
    onLocate: (coords: { longitude: number; latitude: number }) => void;
  }) => (
    <button
      type="button"
      onClick={() => onLocate({ longitude: 122.235, latitude: 10.641 })}
    >
      My location
    </button>
  ),
  useMap: () => ({ map: null }),
}));

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('OfficeInfoEditorPage', () => {
  it('shows the saved office details', async () => {
    respondWith(200, defaultOfficeInfo);
    renderWithProviders(<OfficeInfoEditorPage />);

    expect(
      await screen.findByDisplayValue(defaultOfficeInfo.address),
    ).toBeDefined();
    expect(
      screen.getByDisplayValue(defaultOfficeInfo.staff[0]!.role),
    ).toBeDefined();
  });

  it('saves every field', async () => {
    const fetch = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? json({ ...defaultOfficeInfo, address: 'New Municipal Hall' })
        : json(defaultOfficeInfo),
    );
    vi.stubGlobal('fetch', fetch);
    renderWithProviders(<OfficeInfoEditorPage />);

    const address = await screen.findByLabelText('Address');
    fireEvent.change(address, { target: { value: 'New Municipal Hall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(
        true,
      ),
    );
    const [, init] = fetch.mock.calls.find(
      ([, init]) => init?.method === 'PUT',
    )!;
    expect(JSON.parse(init!.body as string)).toEqual({
      ...defaultOfficeInfo,
      address: 'New Municipal Hall',
    });
  });

  it('saves the pinned location and its place name', async () => {
    const fetch = vi.fn((url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? json(defaultOfficeInfo)
        : url.includes('/geo/reverse')
          ? json({ label: 'Zulueta Avenue, Baybay Sur', barangay: null })
          : json(defaultOfficeInfo),
    );
    vi.stubGlobal('fetch', fetch);
    renderWithProviders(<OfficeInfoEditorPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'My location' }));
    await screen.findByDisplayValue('Zulueta Avenue, Baybay Sur');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(
        true,
      ),
    );
    const [, init] = fetch.mock.calls.find(
      ([, init]) => init?.method === 'PUT',
    )!;
    expect(JSON.parse(init!.body as string)).toMatchObject({
      address: 'Zulueta Avenue, Baybay Sur',
      location: { lng: 122.235, lat: 10.641 },
    });
  });

  it('saves numbers in their written form and blanks as null', async () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      () => json(defaultOfficeInfo),
    );
    vi.stubGlobal('fetch', fetch);
    renderWithProviders(<OfficeInfoEditorPage />);

    fireEvent.change(await screen.findByLabelText('Phone 1'), {
      target: { value: '+63 966 243 0331' },
    });
    fireEvent.change(screen.getByLabelText('Facebook page (optional)'), {
      target: { value: '  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(
        true,
      ),
    );
    const [, init] = fetch.mock.calls.find(
      ([, init]) => init?.method === 'PUT',
    )!;
    const body = JSON.parse(init!.body as string);
    expect(body.phones[0]).toBe('0966 243 0331');
    expect(body.facebook).toBeNull();
  });

  it('shows what is wrong and saves nothing for an invalid number', async () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      () => json(defaultOfficeInfo),
    );
    vi.stubGlobal('fetch', fetch);
    renderWithProviders(<OfficeInfoEditorPage />);

    fireEvent.change(await screen.findByLabelText('Phone 1'), {
      target: { value: '337-6249' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(/Enter a landline with its area code/),
    ).toBeDefined();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(
      false,
    );
  });

  it('keeps the form open when the API rejects the change', async () => {
    const fetch = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? json({ statusCode: 500 }, 500)
        : json(defaultOfficeInfo),
    );
    vi.stubGlobal('fetch', fetch);
    renderWithProviders(<OfficeInfoEditorPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await screen.findByText("Couldn't save. Try again.")).toBeDefined();
  });

  it('offers a retry when loading fails', async () => {
    respondWith(500);
    renderWithProviders(<OfficeInfoEditorPage />);

    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });
});
