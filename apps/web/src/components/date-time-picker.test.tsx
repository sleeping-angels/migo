import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/testing/render';
import { DateTimePicker } from './date-time-picker';

describe('DateTimePicker', () => {
  it('updates the selected local time without changing its date', async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <DateTimePicker
        id="respond-by"
        label="Respond by"
        value="2026-12-08T10:00"
        min="2026-12-07T12:30"
        onChange={onChange}
      />,
    );

    fireEvent.click(await screen.findByLabelText('Respond by time'));
    const [, minutes] = screen.getAllByRole('listbox');
    fireEvent.click(within(minutes!).getByRole('option', { name: '45' }));

    expect(onChange).toHaveBeenCalledWith('2026-12-08T10:45');
  });

  it('requires a date before allowing a time', async () => {
    renderWithProviders(
      <DateTimePicker
        id="respond-by"
        label="Respond by"
        value=""
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByLabelText('Respond by time')).toHaveProperty(
      'disabled',
      true,
    );
    const dateButton = screen.getByRole('button', { name: 'Respond by date' });
    expect(dateButton.textContent).toContain('Choose a date');
  });
});
