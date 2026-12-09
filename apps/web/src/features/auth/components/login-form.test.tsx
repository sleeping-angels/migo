import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/testing/render';
import { LoginForm } from './login-form';

const TOO_SHORT = 'Password must be at least 8 characters long.';

describe('LoginForm', () => {
  it('waits until the field is left before flagging it, then clears as it becomes valid', async () => {
    renderWithProviders(<LoginForm />, { path: '/login' });
    const password = await screen.findByLabelText('Password');

    fireEvent.change(password, { target: { value: 'abc' } });
    expect(screen.queryByText(TOO_SHORT)).toBeNull();

    fireEvent.blur(password);
    expect(await screen.findByText(TOO_SHORT)).toBeDefined();

    fireEvent.change(password, { target: { value: 'abcdefgh' } });
    expect(screen.queryByText(TOO_SHORT)).toBeNull();
  });

  it('flags every invalid field on submit', async () => {
    renderWithProviders(<LoginForm />, { path: '/login' });
    fireEvent.click(await screen.findByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText('Enter a valid email address'),
    ).toBeDefined();
    expect(screen.getByText(TOO_SHORT)).toBeDefined();
  });
});
