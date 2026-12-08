import { createFileRoute, redirect } from '@tanstack/react-router';
import { RouteError } from '@/components/route-error';
import { LoginForm } from '@/features/auth';
import { authQueries } from '@/features/auth/routing';
import { noindexHead } from '@/lib/seo';

/**
 * Only same-site paths, so `?redirect=` can't send users to another site.
 * Parses like the browser does, so tricks like `/\evil.site` are caught.
 */
function safePath(value: unknown) {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin
      ? url.pathname + url.search + url.hash
      : undefined;
  } catch {
    return undefined;
  }
}

export const Route = createFileRoute('/login')({
  head: () => noindexHead('Responder sign in · MIGO'),
  validateSearch: (search): { redirect?: string } => ({
    redirect: safePath(search.redirect),
  }),
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData({
      ...authQueries.session(),
      revalidateIfStale: true,
    });
    if (session) {
      throw redirect({ href: search.redirect ?? '/dashboard' });
    }
  },
  component: LoginForm,
  errorComponent: RouteError,
});
