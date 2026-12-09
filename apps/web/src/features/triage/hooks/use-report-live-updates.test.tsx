import { REPORT_EVENTS } from '@repo/shared';
import { QueryClient } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { authQueries } from '@/features/auth';
import { renderWithProviders } from '@/testing/render';
import { IncidentsWorkspace } from '../components/incidents-workspace';
import { useReportLiveUpdates } from './use-report-live-updates';

// Handlers the page subscribed, so a test can push an event as the server would.
const handlers = vi.hoisted(
  () => new Map<string, (payload: unknown) => void>(),
);
vi.mock('@/features/realtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/realtime')>()),
  useRealtimeEvent: (event: string, handler: (payload: unknown) => void) => {
    handlers.set(event, handler);
  },
  useRealtimeReconnect: () => {},
}));

// jsdom has no Web Audio; which sound plays is the outcome to check.
const playSound = vi.hoisted(() =>
  vi.fn<(name: string) => boolean>(() => true),
);
vi.mock('@/lib/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sound')>()),
  playSound,
}));

/** Fires `event` with `payload` as if the realtime server pushed it. */
function emit(event: string, payload: unknown = item) {
  act(() => handlers.get(event)?.(payload));
}

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const at = new Date().toISOString();

// A report just submitted, as the feed API sends it.
const item = {
  id,
  status: 'pending',
  isProxy: false,
  incidentType: { id, code: 'flood', name: 'Flood' },
  severity: 'moderate',
  barangay: { id, name: 'Tacas' },
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  severityEstimated: false,
  parseConfidence: null,
  resident: { id, name: 'Andrian' },
  creator: null,
  victimCount: 0,
  firstMessage: 'Gataas na baha diri',
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

/**
 * Answers every request with a page of `items`, a fresh response each time:
 * the page also loads its filters' lists, and a response reads only once.
 */
function respondWithPage(items: unknown[]) {
  const body = JSON.stringify({
    items,
    page: 1,
    pageSize: 25,
    total: items.length,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(body))),
  );
}

/** The incidents page as the dashboard layout runs it: listening for report events. */
function LiveIncidents() {
  useReportLiveUpdates();
  return <IncidentsWorkspace />;
}

describe('useReportLiveUpdates', () => {
  it('shows a new report in the feed without a page refresh', async () => {
    respondWithPage([]);
    renderWithProviders(<LiveIncidents />, { path: '/dashboard/incidents' });
    expect(await screen.findByText('No reports yet')).toBeDefined();

    respondWithPage([item]);
    emit(REPORT_EVENTS.created);

    expect(await screen.findByText('Gataas na baha diri')).toBeDefined();
    expect(screen.getByText('New')).toBeDefined();
  });

  describe('sounds', () => {
    const critical = { ...item, severity: 'critical' };

    /**
     * Renders the live page, signed in as `me`, with `items` in the feed, and
     * waits until it listens for events.
     */
    async function renderLive(items: unknown[] = []) {
      // Back to playing every sound, and no calls yet.
      playSound.mockReset();
      respondWithPage(items);
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      queryClient.setQueryData(authQueries.session().queryKey, {
        user: { id: 'me' },
      } as never);
      renderWithProviders(<LiveIncidents />, {
        path: '/dashboard/incidents',
        queryClient,
      });
      await screen.findByText(
        items.length ? 'Gataas na baha diri' : 'No reports yet',
      );
    }

    it('chimes for a message on a report already taken up', async () => {
      await renderLive();
      emit(REPORT_EVENTS.message, { ...item, status: 'dispatched' });
      expect(playSound).toHaveBeenCalledWith('newReport');
    });

    it('chimes for a new report', async () => {
      await renderLive();
      emit(REPORT_EVENTS.created);
      expect(playSound.mock.calls).toEqual([['newReport']]);
    });

    it('plays only the critical alert for a new critical report', async () => {
      await renderLive();
      emit(REPORT_EVENTS.created, critical);
      expect(playSound.mock.calls).toEqual([['criticalReport']]);
    });

    it('chimes for a new critical report when the critical alert is off', async () => {
      await renderLive();
      playSound.mockImplementation((name) => name !== 'criticalReport');
      emit(REPORT_EVENTS.created, critical);
      expect(playSound.mock.calls.at(-1)).toEqual(['newReport']);
    });

    it('plays the critical alert once when a pending report turns critical', async () => {
      await renderLive();
      emit(REPORT_EVENTS.updated);
      emit(REPORT_EVENTS.updated, critical);
      emit(REPORT_EVENTS.updated, critical);
      expect(playSound.mock.calls).toEqual([['criticalReport']]);
    });

    it('stays quiet for a report already critical when the page loaded', async () => {
      await renderLive([critical]);
      emit(REPORT_EVENTS.updated, critical);
      expect(playSound).not.toHaveBeenCalled();
    });

    it('plays the critical alert once it is switched back on', async () => {
      await renderLive();
      emit(REPORT_EVENTS.updated);
      playSound.mockImplementation((name) => name !== 'criticalReport');
      emit(REPORT_EVENTS.updated, critical);
      playSound.mockImplementation(() => true);
      emit(REPORT_EVENTS.updated, critical);
      emit(REPORT_EVENTS.updated, critical);
      expect(playSound.mock.calls).toEqual([
        ['criticalReport'],
        ['criticalReport'],
      ]);
    });

    it('stays quiet for a report the responder logged', async () => {
      await renderLive();
      emit(REPORT_EVENTS.created, {
        ...critical,
        creator: { id: 'me', name: 'Andrian' },
      });
      expect(playSound).not.toHaveBeenCalled();
    });

    it('stays quiet when a report past pending is critical', async () => {
      await renderLive();
      emit(REPORT_EVENTS.updated, { ...critical, status: 'validated' });
      expect(playSound).not.toHaveBeenCalled();
    });
  });
});
