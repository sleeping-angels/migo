import { defaultOfficeInfo } from '@repo/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { OfficeInfoEditorPage } from './office-info-editor-page';

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('OfficeInfoEditorPage', () => {
  it('shows the saved office details', async () => {
    respondWith(200, defaultOfficeInfo);
    renderWithProviders(<OfficeInfoEditorPage />);

    expect(
      await screen.findByDisplayValue(defaultOfficeInfo.address),
    ).toBeDefined();
    expect(screen.getByDisplayValue(defaultOfficeInfo.staff)).toBeDefined();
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
