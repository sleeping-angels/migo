import { QueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { authQueries } from '@/features/auth';
import { renderWithProviders } from '@/testing/render';
import { HelpPage } from './help-page';

function render(role: 'admin' | 'responder') {
  const queryClient = new QueryClient();
  queryClient.setQueryData(authQueries.session().queryKey, {
    user: { id: 'u1', role },
  } as never);
  return renderWithProviders(<HelpPage />, { queryClient });
}

/** The page a section's link opens. */
function linkOf(title: string) {
  return screen
    .getByRole('heading', { name: title })
    .closest('section')
    ?.querySelector('a')
    ?.getAttribute('href');
}

describe('HelpPage', () => {
  it('shows responders their tasks without the admin ones', async () => {
    render('responder');
    await screen.findByRole('heading', { name: 'Handle a report' });
    expect(linkOf('Handle a report')).toBe('/dashboard/incidents');
    expect(screen.queryByRole('heading', { name: 'Admin' })).toBeNull();
  });

  it('adds the admin tasks for admins', async () => {
    render('admin');
    await screen.findByRole('heading', { name: 'Admin' });
    expect(linkOf('Update office info')).toBe('/dashboard/admin/office');
  });
});
