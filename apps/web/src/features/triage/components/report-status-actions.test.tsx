import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast, Toaster } from 'sonner';
import { renderWithProviders, respondWith } from '@/testing/render';
import { ReportStatusActions } from './report-status-actions';

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';

const post = () =>
  vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST');

const at = '2026-10-29T08:30:00.000Z';

// The report as the API returns it after a move or an undo.
const detail = {
  id,
  status: 'dispatched',
  isProxy: false,
  incidentType: { id, code: 'flood', name: 'Flood' },
  severity: 'high',
  anyoneHurt: null,
  barangay: { id, name: 'Tacas' },
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  severityEstimated: false,
  parseConfidence: null,
  resident: { id, name: 'Pedro Cruz', contactNumber: '09171234567' },
  creator: null,
  victims: [],
  messages: [],
  edits: [],
  intakeOpen: false,
  locationOutsideMiagao: false,
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

describe('ReportStatusActions', () => {
  // Toasts live in a module-level store, so clear them between tests.
  afterEach(() => toast.dismiss());

  it('offers only the next moves the lifecycle allows', async () => {
    renderWithProviders(
      <ReportStatusActions reportId={id} status="validated" />,
    );
    expect(
      await screen.findByRole('button', { name: 'Mark dispatched' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Mark invalid' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Validate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull();
  });

  it('offers nothing for a closed report', async () => {
    renderWithProviders(
      <>
        <p>Closed</p>
        <ReportStatusActions reportId={id} status="closed" />
      </>,
    );
    await screen.findByText('Closed');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('validates only after the responder confirms', async () => {
    respondWith(500, {});
    renderWithProviders(<ReportStatusActions reportId={id} status="pending" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Validate' }));
    expect(await screen.findByText('Validate this report?')).toBeDefined();
    expect(post()).toBeUndefined();

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Validate',
      }),
    );
    await waitFor(() => expect(post()).toBeDefined());
    const [url, init] = post()!;
    expect(String(url)).toMatch(new RegExp(`/triage/reports/${id}/status$`));
    expect(JSON.parse(init!.body as string)).toEqual({ status: 'validated' });
  });

  it('says validating confirms a severity MIGO estimated', async () => {
    renderWithProviders(
      <ReportStatusActions
        reportId={id}
        status="pending"
        estimatedSeverity="critical"
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Validate' }));
    expect(
      await screen.findByText(/confirms the severity MIGO estimated, Critical/),
    ).toBeDefined();
  });

  it('marks dispatched without asking', async () => {
    respondWith(500, {});
    renderWithProviders(
      <ReportStatusActions reportId={id} status="validated" />,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark dispatched' }),
    );
    await waitFor(() => expect(post()).toBeDefined());
    expect(JSON.parse(post()![1]!.body as string)).toEqual({
      status: 'dispatched',
    });
  });

  it('offers Undo after a move, which asks the API to reverse it', async () => {
    // A fresh response per request: the move, then the undo.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(detail)))),
    );
    renderWithProviders(
      <>
        <ReportStatusActions reportId={id} status="validated" />
        <Toaster />
      </>,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark dispatched' }),
    );
    expect(await screen.findByText('Moved to Dispatched.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undone. Back to Validated.')).toBeDefined();
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(String(url)).toMatch(
      new RegExp(`/triage/reports/${id}/status/undo$`),
    );
    // Names the move it belongs to, so a newer move isn't the one undone.
    expect(JSON.parse(String(init?.body))).toEqual({
      from: 'validated',
      to: 'dispatched',
    });
  });

  it('says so when the undo comes too late', async () => {
    const responses = [
      new Response(JSON.stringify(detail)),
      new Response(JSON.stringify({ message: 'Too late' }), { status: 409 }),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(responses.shift()!)),
    );
    renderWithProviders(
      <>
        <ReportStatusActions reportId={id} status="validated" />
        <Toaster />
      </>,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark dispatched' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText('Too late to undo; the report changed.'),
    ).toBeDefined();
  });
});
