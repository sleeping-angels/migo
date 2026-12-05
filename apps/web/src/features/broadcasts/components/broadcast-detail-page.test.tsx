import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { BroadcastDetailContent } from './broadcast-detail-page';

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';

const advisory = {
  id,
  kind: 'advisory',
  messageBody: 'Gale warning\n\nStay clear of the shore.',
  sentAt: '2026-10-29T08:30:00.000Z',
  createdBy: { id: 'responder-1', name: 'Maria Santos' },
  deliveries: { queued: 1, sent: 12, failed: 2, outside_window: 3 },
};

describe('BroadcastDetailPage', () => {
  it('shows the advisory and its delivery outcomes', async () => {
    respondWith(200, advisory);
    renderWithProviders(<BroadcastDetailContent broadcastId={id} />);

    expect(
      await screen.findByRole('heading', { name: 'Gale warning' }),
    ).toBeDefined();
    expect(screen.getByText('Stay clear of the shore.')).toBeDefined();
    expect(screen.getByText(/Sent by Maria Santos/)).toBeDefined();
    expect(screen.getByText('Total deliveries')).toBeDefined();
    expect(screen.getByText('18')).toBeDefined();
    expect(screen.getByText('12')).toBeDefined();
    expect(screen.getByText('Outside messaging window')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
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
});
