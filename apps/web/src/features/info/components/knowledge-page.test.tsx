import type { KnowledgeEntry } from '@repo/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { KnowledgePage } from './knowledge-page';

const goBag: KnowledgeEntry = {
  id: '3b241101-e2bb-4255-8caf-4136c566a962',
  title: 'What should be in my go-bag?',
  body: 'Water, food and a flashlight for three days.',
  language: 'eng',
  isActive: true,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
};
const retired: KnowledgeEntry = {
  id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  title: 'Old answer',
  body: 'No longer published.',
  language: 'tgl',
  isActive: false,
  updatedAt: new Date('2026-11-01T00:00:00Z'),
};

const wire = (entry: KnowledgeEntry) => ({
  ...entry,
  updatedAt: entry.updatedAt.toISOString(),
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** Answers the list with `rows()` and each write with `write`. */
function stubApi(rows: () => KnowledgeEntry[], write: () => Promise<Response>) {
  const fetch = vi.fn((_url: string, init?: RequestInit) =>
    init?.method && init.method !== 'GET' ? write() : json(rows().map(wire)),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const writes = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => ({
      url,
      method: init!.method,
      body: JSON.parse(init!.body as string),
    }));

const checked = (label: string) =>
  screen.getByLabelText(label).getAttribute('aria-checked');

describe('KnowledgePage', () => {
  it('lists active and retired entries', async () => {
    respondWith(200, [wire(goBag), wire(retired)]);
    renderWithProviders(<KnowledgePage />);

    expect(await screen.findByText(goBag.title)).toBeDefined();
    expect(checked(`${goBag.title} is active`)).toBe('true');
    expect(checked('Old answer is active')).toBe('false');
  });

  it('retires an entry', async () => {
    let rows = [goBag];
    const fetch = stubApi(
      () => rows,
      () => {
        rows = [{ ...goBag, isActive: false }];
        return json(wire(rows[0]!));
      },
    );
    renderWithProviders(<KnowledgePage />);

    fireEvent.click(await screen.findByLabelText(`${goBag.title} is active`));

    await waitFor(() =>
      expect(checked(`${goBag.title} is active`)).toBe('false'),
    );
    expect(writes(fetch)).toEqual([
      {
        url: expect.stringMatching(/\/info\/knowledge\/3b24.+$/),
        method: 'PATCH',
        body: { isActive: false },
      },
    ]);
  });

  it('adds an entry', async () => {
    const added = {
      ...goBag,
      id: crypto.randomUUID(),
      title: 'Storm kit',
      body: 'Keep a radio and spare batteries.',
    };
    let rows = [goBag];
    const fetch = stubApi(
      () => rows,
      () => {
        rows = [goBag, added];
        return json(wire(added), 201);
      },
    );
    renderWithProviders(<KnowledgePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add answer' }));
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: added.title },
    });
    fireEvent.change(screen.getByLabelText('Answer'), {
      target: { value: added.body },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText(added.title)).toBeDefined();
    expect(writes(fetch)).toEqual([
      {
        url: expect.stringMatching(/\/info\/knowledge$/),
        method: 'POST',
        body: {
          title: added.title,
          body: added.body,
          language: 'eng',
        },
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Add answer' }));

    expect(screen.getByLabelText('Title')).toHaveProperty('value', '');
    expect(screen.getByLabelText('Answer')).toHaveProperty('value', '');
  });

  it('edits an entry', async () => {
    let rows = [goBag];
    const fetch = stubApi(
      () => rows,
      () => {
        rows = [{ ...goBag, body: 'Water and food for three days.' }];
        return json(wire(rows[0]!));
      },
    );
    renderWithProviders(<KnowledgePage />);

    fireEvent.click(
      await screen.findByRole('button', { name: `Edit ${goBag.title}` }),
    );
    fireEvent.change(screen.getByLabelText('Answer'), {
      target: { value: 'Water and food for three days.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(writes(fetch)[0]!.body).toEqual({
        title: goBag.title,
        body: 'Water and food for three days.',
        language: 'eng',
      }),
    );
  });

  it('offers a retry when loading fails', async () => {
    respondWith(500);
    renderWithProviders(<KnowledgePage />);

    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeDefined();
  });
});
