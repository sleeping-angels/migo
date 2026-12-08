import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/components/theme-provider';
import { renderWithProviders, respondWith } from '@/testing/render';
import { authQueries } from '../queries';
import { SettingsPage } from './settings-page';

/** Renders the page signed in as Ana, once it has mounted. */
async function render() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(authQueries.session().queryKey, {
    user: { id: 'u1', name: 'Ana Responder', email: 'ana@example.com' },
  } as never);
  renderWithProviders(
    <ThemeProvider>
      <SettingsPage />
    </ThemeProvider>,
    { queryClient },
  );
  await screen.findByRole('heading', { name: 'Settings' });
}

function openAccountTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Account' }));
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('SettingsPage', () => {
  it('saves a new name', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ status: true }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await render();

    type('Name', 'Ana Reyes');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toMatch(/\/update-user$/);
    expect(JSON.parse(init.body)).toEqual({ name: 'Ana Reyes' });
  });

  it("refuses a confirmation that doesn't match", async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await render();
    openAccountTab();

    type('Current password', 'old-password');
    type('New password', 'new-password');
    type('Confirm new password', 'other-password');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText("Passwords don't match.")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('changes the password and signs out other devices by default', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ token: null }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await render();
    openAccountTab();

    type('Current password', 'old-password');
    type('New password', 'new-password');
    type('Confirm new password', 'new-password');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toMatch(/\/change-password$/);
    expect(JSON.parse(init.body)).toEqual({
      currentPassword: 'old-password',
      newPassword: 'new-password',
      revokeOtherSessions: true,
    });
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Current password') as HTMLInputElement).value,
      ).toBe(''),
    );
  });

  it('shows why a password change was refused', async () => {
    respondWith(400, { code: 'INVALID_PASSWORD', message: 'Invalid password' });
    await render();
    openAccountTab();

    type('Current password', 'wrong-password');
    type('New password', 'new-password');
    type('Confirm new password', 'new-password');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('Invalid password')).toBeTruthy();
  });

  it("says the server can't be reached when the request fails", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );
    await render();

    type('Name', 'Ana Reyes');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText("Can't reach the server. Try again."),
    ).toBeTruthy();
  });

  describe('sounds', () => {
    function openPreferencesTab() {
      fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));
    }

    it('keeps a sound switched off after a reload', async () => {
      localStorage.clear();
      await render();
      openPreferencesTab();
      fireEvent.click(screen.getByRole('switch', { name: /Critical report/ }));
      cleanup();

      await render();
      openPreferencesTab();

      const critical = screen.getByRole('switch', { name: /Critical report/ });
      expect(critical.getAttribute('aria-checked')).toBe('false');
      const newReport = screen.getByRole('switch', { name: /New report/ });
      expect(newReport.getAttribute('aria-checked')).toBe('true');
    });

    it('disables each sound while sounds are off', async () => {
      localStorage.clear();
      await render();
      openPreferencesTab();

      fireEvent.click(screen.getByRole('switch', { name: 'Play sounds' }));

      const newReport = screen.getByRole('switch', { name: /New report/ });
      expect(newReport.getAttribute('aria-disabled')).toBe('true');
    });
  });
});
