import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { FaqPage } from './faq-page';

const goBag = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Ano ang dapat sulod sang go-bag?',
  body: 'Tubig, pagkaon, flashlight, radyo, bulong kag kopya sang ID.',
  language: 'hil',
};

const office = {
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Office hours and location',
  body: 'MDRRMO Miagao is at the Municipal Hall and open 24/7 for emergencies.',
  language: 'eng',
};

describe('FaqPage', () => {
  it('lists every entry in one list and opens an answer', async () => {
    respondWith(200, [goBag, office]);
    renderWithProviders(<FaqPage />);

    const trigger = await screen.findByRole('button', { name: goBag.title });
    expect(screen.queryByRole('heading', { name: 'English' })).toBeNull();
    expect(screen.getByRole('button', { name: office.title })).toBeDefined();

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(goBag.body)).toBeDefined();
  });

  it('says so when no answers are published', async () => {
    respondWith(200, []);
    renderWithProviders(<FaqPage />);

    expect(await screen.findByText('No answers yet')).toBeDefined();
  });

  it('offers a retry when the answers fail to load', async () => {
    respondWith(500);
    renderWithProviders(<FaqPage />);

    const retry = await screen.findByRole('button', { name: 'Try again' });
    respondWith(200, [office]);
    fireEvent.click(retry);

    expect(
      await screen.findByRole('button', { name: office.title }),
    ).toBeDefined();
  });
});
