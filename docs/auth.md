# Auth

Sessions and role guards. A platform module: no epic of its own.

- API: `apps/api/src/auth/`
- Web: `apps/web/src/features/auth/`

## Guards

- API: every route needs a session (Better Auth global guard). `@AllowAnonymous()` opens a route; `@Roles([...])` restricts it. Public routes that cost something per call add `@UseGuards(ThrottlerGuard)` for per-IP limits (`ThrottlerModule` in `AppModule`; override with `@Throttle`). Limits are kept in memory per instance, and `trust proxy` makes them key on the client's IP behind Render.
- Web: `/dashboard/_app` redirects signed-out users to `/login`. `requireRole` in a route's `beforeLoad` hides pages from other roles; the API's `@Roles` is what enforces access.

## Settings

`/dashboard/settings` (from the user menu) lets any signed-in staff member change their own name (Profile tab) and password (Account tab) through Better Auth's `updateUser` and `changePassword`, and pick a theme and sounds (Preferences tab), both saved per device; the theme matches the header toggle. `SoundField` has a Play sounds switch, a volume slider, and a switch and preview button for each sound in the catalog (see [architecture.md](architecture.md#device-settings-and-sounds)). Changing the password needs the current one and signs out other sessions unless unticked. Email can't be changed, by staff or admins, until invite email (#69) can verify a new address; Better Auth's `changeEmail` stays off.
