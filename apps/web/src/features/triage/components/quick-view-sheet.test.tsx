import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, respondWith } from '@/testing/render';
import { QuickViewSheet } from './quick-view-sheet';

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';

describe('QuickViewSheet', () => {
  it('closes on Escape but not on a click outside it', async () => {
    respondWith(404, {});
    const onClose = vi.fn();
    renderWithProviders(
      <>
        <button type="button">A row behind the sheet</button>
        <QuickViewSheet reportId={id} onClose={onClose} />
      </>,
    );
    const sheet = await screen.findByRole('dialog', { name: 'Quick view' });

    fireEvent.pointerDown(screen.getByText('A row behind the sheet'));
    fireEvent.click(screen.getByText('A row behind the sheet'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
