# Residents

Lets responders browse residents and view a resident's profile.

- API: `apps/api/src/residents/`
- Web: `apps/web/src/features/residents/`
- Schemas: `packages/shared/src/residents/`

## Endpoints

Both need a signed-in responder or admin (`@Roles` on the controller); any other role gets 403.

- `GET /residents`: every resident as a `residentListItemSchema`, ordered by name. Carries the barangay name, report count and last messaged time.
- `GET /residents/:id`: one resident as `residentProfileSchema`, the list item plus `age`, `sex` and `locationText`. 400 for a malformed ID, 404 when no resident has it. Keep it off public pages as it carries the contact number.
- `PUT /residents/:id`: replaces a resident's editable details and returns the saved profile as `residentProfileSchema`. 400 for a malformed ID or invalid body, 404 when no resident has that ID. Any signed-in responder or admin can edit (`@Roles` on the controller).

`ResidentsService` keeps the shared columns in `listColumns` so the list and the profile don't drift.

## Dashboard

- `/dashboard/residents`: the directory. Each name links to the profile.
- `/dashboard/residents/:residentId`: the profile. Shows contact number, barangay, home address, age, sex, preferred language and advisory opt-in.

Both routes live under the dashboard layout, not `_resident`, which is the public view.

The web app reads the list with `residentQueries.list()` and each profile with `residentQueries.detail(id)`, both under `residentQueries.all()`.

## Editing a profile

The profile page's **Edit profile** button opens a dialog (`apps/web/src/features/residents/components/edit-resident-dialog.tsx`). It edits name, contact number, age, sex, home address, preferred language and the advisory opt-in. Barangay is read-only for now: the profile returns its name, not its ID.

- The form holds text. On submit, blanks become `null` and age becomes a number, then `residentUpdateSchema` validates the result. Errors show under the field they belong to.
- Every field is sent on each save, so the endpoint is a `PUT` and there is no partial update.
- `useUpdateResident` (`features/residents/mutations.ts`) sends the request, then invalidates `residentQueries.all()`. That refreshes the directory and the profile.
- The form mounts only while the dialog is open, so each edit starts from current data and cancelled edits are discarded.
- Contact numbers go through `contactNumberSchema`, so `+63 909-992-3581` is saved as `09099923581`, the same as in chat. The saved number is what the next report reuses.
- Edits are not audited. `ReportEdit` covers reports only.

## Contracts

| Schema                   | Shape                                                                 |
| ------------------------ | --------------------------------------------------------------------- |
| `residentListItemSchema` | A resident as the directory lists it                                  |
| `residentProfileSchema`  | The list item plus age, sex and home address                          |
| `residentIdParamsSchema` | `{ id }` route params for one resident                                |
| `residentUpdateSchema`   | `PUT /residents/:id` body: every editable field, `null` where unknown |
