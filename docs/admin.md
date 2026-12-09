# Admin

Accounts, invites, incident types, agencies and barangay flags (EP10). Knowledge-base and
office-info editors use the same admin-only dashboard shell but belong to
`info`; see [info.md](info.md).

- API: `apps/api/src/admin/`
- Web: `apps/web/src/features/admin/`

## Users

`GET /admin/users` lists accounts; `PATCH /admin/users/:id` changes `role`, `active`, or both. Both are admin-only.

- Deactivating sets Better Auth's `banned` flag, which blocks sign-in, and deletes the user's sessions. Accounts are never deleted, so their reports and messages keep their author.
- Admins can't change their own account (403), so the acting admin always remains an admin.

## Invites

Sign-up stays disabled; new accounts come from invite links (FR36). The link is emailed when email is set up ([mail.md](mail.md)); admins can always copy it and send it themselves, e.g. over Messenger.

- `GET /admin/invites` lists open invites (not accepted or revoked), newest first, expired ones included.
- `POST /admin/invites { email, role }` returns 201 with the invite, its `url` and `email`: `sent`, `disabled` (email isn't set up) or `failed`. Email never blocks the invite. The email is trimmed and lower-cased. 409 when the email has an account or an open invite; an expired invite still holds its email until revoked.
- `POST /admin/invites/:id/revoke` sets `revoked_at` (204); 404 when no open invite has that ID. Invites are never deleted.
- `GET /invites/:token` (public) shows the invite's email and role. `POST /invites/:token/accept { name, password }` (public) creates the account through Better Auth's `createUser` with the invited email and role, and marks the invite accepted (204). Both answer 404 for a link that's unknown, expired, revoked or used, and are throttled per IP.

The link is `{WEB_URL}/invite/{token}`: 32 random bytes, valid for 7 days. Only the token's SHA-256 hash is stored, so the link is shown once; a lost link means revoke and reinvite. Accepting locks the invite row, so two submits of one link can't both create an account.

## Dashboard

All `/dashboard/admin/*` pages are admin-only (`requireRole` on the `admin` layout route). `/dashboard/admin` redirects to Users.

- `/dashboard/admin/users`: every account with its role and an active switch. Invite opens a dialog that asks for an email and role, then shows the link to copy and says whether it was emailed. Pending invites are listed below, with Revoke.
- `/invite/:token` (public): the invitee sets their name and password, then signs in at `/login`.
- `/dashboard/admin/incident-types`: lists every incident type; admins add, rename, retire and delete retired, unused ones (see below).
- `/dashboard/admin/agencies`: lists every partner agency; admins add, edit, retire and delete retired, unused private ones (see below).
- `/dashboard/admin/barangays`: every barangay's Coastal and Upland switches and hazards, which decide who an advisory reaches. A map colors each barangay by coastal, upland, both or neither. The name search (`?barangay=`) filters the table and outlines its matches on the map, and clicking a barangay on the map searches for it. Each change saves at once through geo's `PATCH /geo/barangays/:id` ([geo.md](geo.md#barangays)).
- `/dashboard/admin/knowledge`: knowledge-base answers for `/faq` and chat. The `info` module owns the page and its API; see [info.md](info.md).
- `/dashboard/admin/office`: the office details `/info` and chat answers show. The `info` module owns the page and its API; see [info.md](info.md).
- `/dashboard/help`: in-app help, the bottom item of the sidebar. Step-by-step tasks grouped as reports, broadcasts, residents, compliance, system and your account, using the real status and severity badges, map pins and facility markers, plus a table of what each role can do. Admins also see the admin tasks. Each task links to its page; the text is static in `help-page.tsx`. Two diagrams, drawn with React Flow and laid out by ELK (`components/flow-diagram.tsx`): the report statuses from `REPORT_STATUS_TRANSITIONS`, and the resident's chat from `CHAT_FLOW` ([intake.md](intake.md#chat-flow-diagram)), where picking a step shows what MIGO says and offers there.

## Incident types

`/admin/incident-types` (admin only) backs the page (FR45):

- `GET` lists every type, retired ones included, by name.
- `POST { name }` adds an active type. Its `code`, the stable key the classifier returns, comes from the name through `incidentTypeCode` (`Storm surge` → `storm_surge`) and never changes. A taken code returns 409.
- `PATCH /:id { name?, isActive?, defaultSeverity? }` renames, retires or restores a type, or sets its default severity (`null` for none); 404 for an unknown ID.
- `DELETE /:id` deletes a retired type nothing uses, such as a mistaken or test entry; 409 when it's active or in use, 404 for an unknown ID.

Each type carries `inUse`: true when a report has it or a `report_edit` names its ID as the old or new value (those values have no foreign key). The page offers delete only for retired types not in use, so a type referenced by a report is never deleted. The delete locks the row and checks again, so a report filed or restore at the same moment wins.

Retiring sets `is_active` to false: intake's `GET /intake/incident-types`, chat's "What happened?" choices and the report form list only active types, while past reports keep theirs. Types added here get the fallback icon unless their code is in `lib/incident-types.ts`.

`default_severity` is the least severity a resident report of the type gets, since residents aren't asked ([intake.md](intake.md#severity)). The migrations seed fire as critical; flood, medical, landslide and earthquake as high; accident, evacuation and road obstruction as moderate; other with none. The page sets it per type from a picker.

## Agencies

`/admin/agencies` (admin only) backs the page (FR46):

- `GET` lists every agency, retired ones included, by name.
- `POST { name, contactNumber }` adds an active, private agency.
- `PUT /:id { name, contactNumber, isPublic, isActive }` replaces every editable field, so the page's switches send the other values unchanged. 404 for an unknown ID.
- `DELETE /:id` deletes a retired, private agency no referral names, such as a mistaken or test entry; 409 when it's active, public or referred to, 404 for an unknown ID.

A taken name returns 409. A public agency needs a contact number (400 otherwise). The add and edit dialog sets the name and number; listing on hotlines and retiring are the table's Public and Active switches. Turning Public on without a number, or clearing a listed agency's number, asks for the number first. Retiring sets `is_active` to false and takes the agency off `/info/hotlines`.

Each agency carries `inUse`: true when an `agency_referral` names it. The page offers delete only for agencies that are retired, private and not in use, so an agency must be retired and unlisted first. The delete locks the row and checks again, so a referral, restore or listing at the same moment wins.
