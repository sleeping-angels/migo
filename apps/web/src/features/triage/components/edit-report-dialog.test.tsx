import { reportDetailSchema } from '@repo/shared';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { geoQueries } from '@/features/geo';
import { intakeQueries } from '@/features/intake';

// MapLibre can't draw in jsdom.
vi.mock('@/components/map', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/ui/map', () => ({
  MapMarker: () => null,
  MarkerContent: () => null,
  MapControls: () => null,
  useMap: () => ({ map: null }),
}));
import { EditReportDialog } from './edit-report-dialog';

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const victimId = '2d3e4f5a-6b0b-4a3f-9e8c-1d2e3f4a5b6c';
const at = '2026-10-29T08:30:00.000Z';

const report = (changes: Record<string, unknown> = {}) =>
  reportDetailSchema.parse({
    id,
    status: 'pending',
    isProxy: true,
    incidentType: { id, code: 'flood', name: 'Flood' },
    severity: 'high',
    anyoneHurt: 'yes',
    barangay: null,
    locationText: 'Santillan Street',
    location: null,
    incidentAt: at,
    sourceChannel: 'messenger',
    parsedAutomatically: true,
    severityEstimated: false,
    parseConfidence: null,
    resident: null,
    creator: null,
    victims: [
      {
        id: victimId,
        sex: 'female',
        ageMin: 72,
        ageMax: 72,
        medicalCondition: 'Cannot walk',
      },
    ],
    messages: [],
    edits: [],
    intakeOpen: false,
    locationOutsideMiagao: false,
    cancelledByResident: false,
    createdAt: at,
    updatedAt: at,
    ...changes,
  });

const patch = () =>
  vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'PATCH');

/** Swaps the report prop, as a live refetch would. */
let refetch: (next: ReturnType<typeof report>) => void;

function Harness({ initial }: { initial: ReturnType<typeof report> }) {
  const [detail, setDetail] = useState(initial);
  useEffect(() => {
    refetch = setDetail;
  }, []);
  return <EditReportDialog report={detail} />;
}

/** Opens the dialog over a cache that already has the form's options. */
async function open(detail = report()) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(intakeQueries.incidentTypes().queryKey, [
    { id, code: 'flood', name: 'Flood' },
  ]);
  queryClient.setQueryData(geoQueries.barangays().queryKey, []);
  respondWith(500, {});
  renderWithProviders(<Harness initial={detail} />, { queryClient });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
}

describe('EditReportDialog', () => {
  it('sends only the fields the responder changed', async () => {
    await open();
    fireEvent.click(
      screen.getByRole('switch', { name: 'Reported for someone else' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patch()).toBeDefined());
    const [url, init] = patch()!;
    expect(String(url)).toMatch(new RegExp(`/triage/reports/${id}$`));
    expect(JSON.parse(init!.body as string)).toEqual({
      isProxy: false,
      updatedAt: at,
    });
  });

  it('sends nothing when nothing changed', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(),
    );
    expect(patch()).toBeUndefined();
  });

  it('keeps existing victims by ID and adds new ones without', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Add person hurt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patch()).toBeDefined());
    expect(JSON.parse(patch()![1]!.body as string)).toEqual({
      victims: [
        {
          id: victimId,
          sex: 'female',
          ageMin: 72,
          ageMax: 72,
          medicalCondition: 'Cannot walk',
        },
        { sex: null, ageMin: null, ageMax: null, medicalCondition: null },
      ],
      updatedAt: at,
    });
  });

  it('keeps a stored age the responder left alone', async () => {
    // "Under 18" parses back as 0-17, so re-sending the text would change it.
    await open(
      report({
        victims: [
          {
            id: victimId,
            sex: null,
            ageMin: null,
            ageMax: 17,
            medicalCondition: null,
          },
        ],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add person hurt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patch()).toBeDefined());
    const [first] = JSON.parse(patch()![1]!.body as string).victims;
    expect(first).toMatchObject({ id: victimId, ageMin: null, ageMax: 17 });
  });

  it('keeps victim IDs from when it opened after a live refetch', async () => {
    await open();
    act(() => refetch(report({ victims: [] })));
    fireEvent.click(screen.getByRole('button', { name: 'Add person hurt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patch()).toBeDefined());
    const [first] = JSON.parse(patch()![1]!.body as string).victims;
    expect(first).toMatchObject({ id: victimId });
  });

  it('removes the victims when no one is hurt after all', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patch()).toBeDefined());
    expect(JSON.parse(patch()![1]!.body as string)).toEqual({
      anyoneHurt: 'no',
      victims: [],
      updatedAt: at,
    });
  });

  it("can't be opened while the resident is still answering", async () => {
    renderWithProviders(
      <EditReportDialog report={report({ intakeOpen: true })} />,
    );
    const button = await screen.findByRole('button', {
      name: /still answering/,
    });
    expect(button.hasAttribute('disabled')).toBe(true);
  });
});
