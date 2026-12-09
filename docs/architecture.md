# Architecture

MIGO is split into vertical modules named after the [TRD](specs/trd.md#modules) module list. A module has the same name everywhere:

- API: `apps/api/src/<module>/`, with routes under `/<module>/...`
- Web: `apps/web/src/features/<module>/`
- Shared schemas: `packages/shared/src/<module>/`
- Docs: `docs/<module>.md`
- Issue label: `mod:<module>`

Route prefix exceptions: Better Auth owns `/api/auth/*`, and chat webhooks stay at `/webhooks/:platform` because the Meta app points there.

## Modules

| Module       | Epic                                  | Web routes                                                                                                                      |
| ------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `intake`     | #5 Report intake                      | `/report`                                                                                                                       |
| `channels`   | #5 Report intake                      | none (web chat is stretch)                                                                                                      |
| `feedback`   | #6 Report feedback                    | `/status/:token`                                                                                                                |
| `residents`  | #7 Resident profile                   | `/dashboard/residents/*`                                                                                                        |
| `info`       | #8 Public information                 | `/`, `/about`, `/faq`, `/info`, `/info/hotlines`, `/privacy`, `/terms`, `/dashboard/admin/knowledge`, `/dashboard/admin/office` |
| `broadcasts` | #9 Broadcasts                         | `/advisories`, `/advisories/:advisoryId`, `/dashboard/broadcasts/*`                                                             |
| `triage`     | #10 Incident triage                   | `/dashboard/incidents/*`                                                                                                        |
| `map`        | #11 Incident visualization            | `/dashboard/map`                                                                                                                |
| `messaging`  | #12 Responder-resident messaging      | none (a panel inside incident and resident pages)                                                                               |
| `compliance` | #13 Compliance records                | `/dashboard/export`                                                                                                             |
| `admin`      | #14 Access control and administration | `/invite/:token`, `/dashboard/admin/*` except `knowledge` and `office`, `/dashboard/help`                                       |

Platform modules have no epic and serve the others: `auth`, `realtime`, `geo`, `jobs` (not created until background jobs land), `database`, `config`, `health`. `auth` owns `/login` and `/dashboard/settings`, and `health` owns `/dashboard/health`. `geo` has no screens of its own: `map` and the location picker use it, and `admin` owns the barangay flags page (`/dashboard/admin/barangays`).

The dashboard home (`/dashboard`) belongs to no module. Its summary widgets come from the modules that own the data.

## API layers

Every API module that stores or reads data has the same three layers:

```
<module>.controller.ts   HTTP only: DTOs, status codes, guards
<module>.service.ts      domain rules; never imports Drizzle, the schema or `db`
<module>.repository.ts   <Module>Repository: the only code that queries the database
```

- Repositories only access data: queries, projections and row mapping. A method names what it reads or writes (`findFeed`, `insertReport`), not why.
- Services hold the rules. Multi-step writes run inside the repository's `transaction(fn)`; repository methods take an optional `tx: Executor` last, defaulting to the database. Advisory locks go through `advisoryLock` in `database/transaction.ts`.
- One repository per module. Two modules may touch the same table for different jobs (intake creates reports, triage reads them), but a module never imports another module's repository, only its exported service.
- Service tests pass a fake repository instead of mocking Drizzle.

## Ownership

- The module that owns the data owns its endpoints and screens, wherever they appear. Knowledge-base edit pages belong to `info`, not `admin`.
- A module may own a view over another module's data if the dependency goes one way. `map` reads reports through triage's exports and owns spatial queries; triage never imports `map`.
- Aggregates (counts, stats) live with the module that owns the data.
- API modules list what they use in `imports` and expose only what others need in `exports`. Only `DatabaseModule` is `@Global`. Code outside Nest DI (Better Auth config, seed scripts) may import `database/client.ts` directly.
- Operational scripts that run outside Nest, such as `messenger:profile`, live in `apps/api/src/scripts/` and may import from any module; modules never import from them.

## Web layout

```
apps/web/src/
  features/<module>/   one folder per module
  components/          app shell and pieces used by two or more features
  components/ui/       shadcn primitives
  lib/                 app-wide helpers (env, format, query client, cn)
  hooks/               app-wide hooks
  routes/              TanStack Router file routes
```

A feature folder holds what it needs from:

- `queries.ts`: the module's query factory (see Data fetching)
- `mutations.ts`: the module's mutation hooks, created with its first mutation
- `components/`: React components, with tests beside them
- `hooks/`, `lib/`: feature-only hooks and helpers
- `index.ts`: the public surface
- `routing.ts`: what route options need, kept light (see Import rules)

## Import rules

- Inside a feature, import with relative paths.
- From outside a feature, import only from its `index.ts` (`@/features/triage`), never from a file inside it. The one exception is `routing.ts`.
- Route options that run outside the page component (`validateSearch`, `loader`, `beforeLoad`) import from the feature's `routing.ts` (`@/features/auth/routing`). The route tree ships in the entry chunk, so a barrel import there would load every component of that feature, MapLibre and dashboard code included, on every page. Keep `routing.ts` to queries, guards and search parsers.
- Feature dependencies go one way. `map` may import `triage`; `triage` never imports `map`.
- Route files only wire a feature in: guards, search params, and the feature's page component.
- Code moves to `components/` or `lib/` once a second feature needs it.

## Device settings and sounds

- A preference that belongs to the browser rather than the account (a shared office computer and a responder's laptop can differ) is a `createDeviceSetting({ key, schema, fallback })` from `@/lib/device-setting`. It saves JSON in localStorage as `migo-<key>`, checks it with the Zod schema on read, so a stale value falls back instead of breaking the page, and updates readers in every tab. Give schema fields a `.catch()` fallback so an added or invalid field keeps the rest of the value. Settings show it in the Preferences tab (`features/auth/components/`). The theme predates it and keeps its own provider, since `index.html` reads it before first paint.
- Sounds are synthesized with Web Audio, so there are no audio files. `SOUNDS` in `@/lib/sound-catalog` is the one list: a label and description for Settings, and the tones. `playSound(name)` from `@/lib/sound` plays one unless the user turned sounds, or that sound, off. A new sound is one catalog entry; Settings lists it with its own switch and preview by itself. Browsers keep sounds silent until the user has interacted with the page; a sound due before then is skipped, not queued. With several tabs open, only one plays sounds (a Web Lock picks it).

## Document head and SEO

- `src/lib/site.ts` is the one list of static public pages (path, title, description) and the private paths that must stay unindexed. `vite.config.ts` imports it to emit `robots.txt` and `sitemap.xml`, so the sitemap can't drift from the routes.
- A public route sets `head: () => pageHead('/path')` in its route file. `pageHead` adds the title, description, Open Graph/Twitter tags and the canonical URL from `VITE_SITE_URL`. Private routes use `noindexHead(title)` instead.
- The advisory detail route is dynamic, so its loader fetches the advisory and its head uses `advisoryHead`. The build fetches published advisories from `VITE_API_URL` to list them in `sitemap.xml` and to prerender `advisories/<id>.html` with that advisory's static head tags, so link scrapers that don't run JS get its preview. Both are snapshots from the last deploy; without the API, the build falls back to the static pages.
- `__root.tsx` renders `<HeadContent />` (TanStack Router head management) and carries the fallback title. The static tags in `index.html` are for crawlers that don't run JS and are marked `data-seo-default`; `main.tsx` removes them before mounting so they can't shadow per-page tags. Tags that never vary by page (OG image, `og:type`, `theme-color`, favicon) stay in `index.html`.
- `public/_headers` repeats the `noindex` rule for `/status/*`, `/login` and `/dashboard/*` at the HTTP level, because non-JS crawlers never see the route head.
- A new public page is added to `PUBLIC_PAGES` (and to `docs/specs/sitemap.md`) in the same PR. A page that must not be indexed is not added; it gets `noindexHead`.

## Data fetching

All requests go through `api` from `@/lib/api` (`get`, `getOrNull`, `post`, `put`, `patch`, `delete`). It sends the session cookie, parses responses with the `@repo/shared` schema, and throws `ApiError` (with `issues` for validation failures).

Each module exports one query factory from `queries.ts`, following TanStack Query's [Query Options API](https://tkdodo.eu/blog/the-query-options-api):

```ts
export const residentQueries = {
  all: () => ['residents'] as const,
  list: () =>
    queryOptions({ queryKey: [...residentQueries.all(), 'list'], queryFn }),
  detail: (id: string) =>
    queryOptions({
      queryKey: [...residentQueries.all(), 'detail', id],
      queryFn,
    }),
};
```

- Every key starts with the module's `all()`, so `invalidateQueries({ queryKey: residentQueries.all() })` refreshes all of a module's data.
- Components call `useQuery(residentQueries.detail(id))` directly; don't wrap a plain query in a custom hook. Loaders and prefetching use the same options.
- Never type a key by hand; read it from the factory (`residentQueries.detail(id).queryKey`). ESLint's `@tanstack/query/prefer-query-options` enforces this.
- Mutations live in `mutations.ts` as `useXMutation` hooks around `useMutation`. `onSuccess` returns the `invalidateQueries` promise for the narrowest affected key, so the mutation stays pending until fresh data arrives.
