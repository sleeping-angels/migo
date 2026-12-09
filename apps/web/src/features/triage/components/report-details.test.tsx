import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { ReportDetails } from './report-details';

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const at = '2026-10-29T08:30:00.000Z';

const wire = {
  id,
  status: 'validated',
  isProxy: false,
  incidentType: { id, code: 'flood', name: 'Flood' },
  severity: 'high',
  anyoneHurt: null,
  barangay: { id, name: 'Tacas' },
  locationText: 'Near the chapel',
  location: null,
  incidentAt: at,
  sourceChannel: 'messenger',
  parsedAutomatically: true,
  severityEstimated: false,
  parseConfidence: { incidentType: 0.9 },
  resident: { id, name: 'Pedro Cruz', contactNumber: '09171234567' },
  creator: null,
  victims: [
    { id, sex: 'female', ageMin: 60, ageMax: null, medicalCondition: 'Asthma' },
  ],
  messages: [
    {
      id,
      direction: 'inbound',
      senderId: null,
      body: 'Baha diri',
      attachments: null,
      createdAt: at,
    },
  ],
  edits: [],
  intakeOpen: false,
  locationOutsideMiagao: false,
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

describe('ReportDetails', () => {
  it('shows the report, contact number and messages', async () => {
    respondWith(200, wire);
    renderWithProviders(<ReportDetails reportId={id} />);
    expect(await screen.findByText('Flood')).toBeDefined();
    expect(
      screen.getByRole('link', { name: '09171234567' }).getAttribute('href'),
    ).toBe('tel:09171234567');
    expect(screen.getByText('Baha diri')).toBeDefined();
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'SPAN' && el.textContent === 'Female · 60+ years old',
      ),
    ).toBeDefined();
    expect(screen.getByText('Asthma')).toBeDefined();
  });

  it('offers a close button only when given onClose', async () => {
    respondWith(200, wire);
    const onClose = vi.fn();
    renderWithProviders(<ReportDetails reportId={id} onClose={onClose} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Close quick view' }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('offers the next status moves', async () => {
    respondWith(200, wire);
    renderWithProviders(<ReportDetails reportId={id} />);
    expect(
      await screen.findByRole('button', { name: 'Mark dispatched' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Mark invalid' })).toBeDefined();
    expect(
      screen
        .getByRole('button', { name: 'Open full report' })
        .getAttribute('href'),
    ).toBe(`/dashboard/incidents/${id}`);
  });

  it('says so when the report does not exist', async () => {
    respondWith(404, { message: 'Report not found' });
    renderWithProviders(<ReportDetails reportId={id} />);
    expect(await screen.findByText("This report doesn't exist.")).toBeDefined();
  });

  // Labels follow message.sender_id and message.attachments (see the API's message schema).
  it('labels senders and location shares', async () => {
    const outbound = {
      direction: 'outbound',
      attachments: null,
      createdAt: at,
    };
    respondWith(200, {
      ...wire,
      messages: [
        { ...outbound, id, senderId: null, body: 'Salamat' },
        {
          ...outbound,
          id: crypto.randomUUID(),
          senderId: 'u1',
          body: 'Padulong na kami',
        },
        {
          id: crypto.randomUUID(),
          direction: 'inbound',
          senderId: null,
          body: null,
          attachments: [{ type: 'location', lat: 10.6, lng: 122.2 }],
          createdAt: at,
        },
      ],
    });
    renderWithProviders(<ReportDetails reportId={id} />);
    expect(await screen.findByText('Shared a location')).toBeDefined();
    expect(screen.getByText('MIGO,')).toBeDefined();
    expect(screen.getByText('Responder,')).toBeDefined();
  });

  it('marks a pin outside Miagao, even with no place written', async () => {
    respondWith(200, {
      ...wire,
      locationText: null,
      locationOutsideMiagao: true,
    });
    renderWithProviders(<ReportDetails reportId={id} />);
    await screen.findByText('Flood');
    expect(screen.getByText('Location').nextSibling?.textContent).toBe(
      'Outside Miagao',
    );
  });

  it('marks a severity MIGO estimated', async () => {
    respondWith(200, { ...wire, severityEstimated: true });
    renderWithProviders(<ReportDetails reportId={id} />);
    await screen.findByText('Flood');
    const severity = screen.getByText('Severity').nextSibling as HTMLElement;
    expect(severity.textContent).toContain('(estimated)');
    expect(severity.querySelector('[title]')?.getAttribute('title')).toMatch(
      /Estimated by MIGO/,
    );
  });

  it('shows "Not given" for an empty field', async () => {
    respondWith(200, {
      ...wire,
      resident: { id, name: 'Juan Dela Cruz', contactNumber: '' },
    });
    renderWithProviders(<ReportDetails reportId={id} />);
    await screen.findByText('Flood');
    expect(screen.getByText('Contact number').nextSibling?.textContent).toBe(
      'Not given',
    );
  });

  it('offers a retry when the API fails', async () => {
    respondWith(500, {});
    renderWithProviders(<ReportDetails reportId={id} />);
    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });
});
