# Residents

Lets responders browse residents and view a resident's profile.

- API: `apps/api/src/residents/`
- Web: `apps/web/src/features/residents/`
- Schemas: `packages/shared/src/residents/`

## Endpoints

All need a signed-in responder or admin (`@Roles` on the controller); any other role gets 403.

- `GET /residents`: every resident as a `residentListItemSchema`, ordered by name. Carries the barangay name, report count and last messaged time.
- `GET /residents/:id`: one resident as `residentProfileSchema`, the list item plus `age`, `sex`, `locationText`, `barangayId` and `location` (the pinned home). 400 for a malformed ID, 404 when no resident has it. Keep it off public pages as it carries the contact number.
- `PUT /residents/:id`: replaces a resident's editable details and returns the saved profile as `residentProfileSchema`. 400 for a malformed ID or invalid body, 404 when no resident has that ID. Any signed-in responder or admin can edit (`@Roles` on the controller).
- `GET /residents/:id/edits`: every edit on the profile as `residentEditSchema` with new field value and old field value, user that did the edit (null when the resident made it from chat), and date of editing, sorted by newest edit. 400 for a malformed ID, 404 when no resident has that ID.
- `GET /residents/:id/reports`: the resident's reports as `residentReportSchema` rows (`id`, `incidentType`, `firstMessage`, `barangay`, `status`, `severity`, `createdAt`), newest first, invalid ones included. 400 for a malformed ID; 404 for an unknown resident.

`ResidentsService` keeps the shared columns in `listColumns` so the list and the profile don't drift.

## Details from residents

`ResidentsService` owns what residents tell MIGO about themselves: name, contact number, age, sex, home address, its barangay and its geocoded point (`ResidentDetails`). Other modules don't write them directly; intake, profile chat and the `/report` form call it (`ResidentsModule` exports the service).

- `details(id)`: the saved details, or null for an unknown resident. Intake reads it so it doesn't ask for a saved detail again.
- `saveDetails(id, details)`: saves the fields given and keeps the rest, so the profile holds the latest of each. Each changed field gets a `ResidentEdit` row with a null `responder_id`, which the edit history shows as "Resident". The barangay is logged too, and the edit history shows it by name; the point isn't, since it follows the address and barangay. 404 for an unknown resident.
- `createResident(details, tx?)`: a new resident with those details, inside the caller's transaction when given one.

## Profile in chat

Residents set and update their own profile from chat with `ProfileChatService` (`apps/api/src/residents/profile-chat.service.ts`), which intake starts on "Edit profile" ([intake.md](intake.md#profile)). It returns each reply and the next `ProfileState` instead of sending, and saves through `saveDetails`, so every change is audited.

- **First setup**, when no age, sex, address or barangay is saved (the name and contact number may already be filled from Facebook or a report): the bot asks each unset detail in turn, in the order contact number, name, age, sex, address and barangay, the contact number first since responders call it back. Each question has Skip and Done (which ends setup), and saved or skipped details aren't asked again in that round.
- **Later**: a card lists the saved details ("Not given" where unset) with a button for each and Done. A tapped detail is asked, then the card returns. A contact number, age or sex typed at the card instead of a tap is saved as that detail; other text leaves the profile.
- Answers: a PH mobile number (`contactNumberSchema`); a name with a letter, up to 100 characters; an age from 0 to 120 ("34", "34 years old"); a sex through `parseSex`; an address up to 200 characters; a barangay by name (`findByName`, then `findIn`). An address that is just a barangay name sets that barangay; otherwise it goes through `resolvePlace` ([geo.md](geo.md#resolving-a-place)), as intake reads places, which sets the barangay it names or its geocoded point falls in, and the point inside it. A new address replaces the old barangay and point. When it resolves to no barangay, the bot says so and asks for the barangay, since advisories target by barangay. Setting the barangay alone drops the point, which may lie outside it. The card shows the barangay's name. An answer that doesn't fit gets the question again.
- The state lives in chat thread state with when it was asked (`askedAt`), and expires after `OPEN_REPORT_MINUTES`.

On a resident's first message, `PlatformNameService` saves the name they go by on the platform (`ChannelsService.senderName`, their Facebook name on Messenger) through `fillName`, which never replaces a name already given. It runs in the background so the first reply doesn't wait on the Graph API, and is audited like a resident's own change. The lookup can finish after the first report reached the feed unnamed, so a saved name sends `report:updated` for the resident's pending reports (`ReportsService.publishResidentChanged`). A Facebook name can be a nickname, so it's a starting point: the resident sees it on their profile card and can change it.

Intake skips the contact number on later reports when the profile has one, and responders see the name and a link to the profile on every report.

## Privacy notice

Residents see the privacy notice (FR41) before MIGO answers them, and `resident.privacy_notice_at` records when. In chat it marks when the send was attempted: if the process stops between the claim and the send, the resident stays recorded without getting the notice, and nothing retries.

- **Chat:** intake calls `PrivacyNoticeService.show` before handling each message. A resident with no `privacy_notice_at` gets a short notice linking to `/privacy`, sent before any reply. The time is claimed with a conditional update before sending, so concurrent messages send it once; a failed send clears it so the next message tries again. It never throws, so the reply to an emergency still goes out.
- **`/report` form:** the form shows the notice above its fields, and `createWebReport` saves the new resident with `privacy_notice_at` set to when the form was sent.

## Dashboard

- `/dashboard/residents`: the directory. Each name links to the profile.
- `/dashboard/residents/:residentId`: the profile. Shows contact number, barangay, home address, age, sex, preferred language and advisory opt-in.
- Below the profile, a Reports card lists the resident's reports, each with an Open full report button to `/dashboard/incidents/:reportId`

Both routes live under the dashboard layout, not `_resident`, which is the public view.

The web app reads the list with `residentQueries.list()` and each profile with `residentQueries.detail(id)` and `residentQueries.reports(id)`, all under `residentQueries.all()`.

## Editing a profile

The profile page's **Edit profile** button opens a dialog (`apps/web/src/features/residents/components/edit-resident-dialog.tsx`). It edits name, contact number, age, sex, home (address, barangay and pin, through `LocationPicker`), preferred language and the advisory opt-in. The point isn't recorded in `ResidentEdit`, since it only follows the address and barangay; moving only the pin still saves.

- The form holds text. On submit, blanks become `null` and age becomes a number, then `residentUpdateSchema` validates the result. Errors show under the field they belong to.
- Every field is sent on each save, so the endpoint is a `PUT` and there is no partial update.
- `useUpdateResident` (`features/residents/mutations.ts`) sends the request, then invalidates `residentQueries.all()`. That refreshes the directory and the profile.
- The form mounts only while the dialog is open, so each edit starts from current data and cancelled edits are discarded.
- Contact numbers go through `contactNumberSchema`, so `+63 909-992-3581` is saved as `09099923581`, the same as in chat. The saved number is what the next report reuses.
- Edits are audited with one row per changed field, written in the update transaction, no-op saves record nothing. Changes residents make from chat are audited the same way, with no responder.

## Contracts

| Schema                   | Shape                                                                 |
| ------------------------ | --------------------------------------------------------------------- |
| `residentListItemSchema` | A resident as the directory lists it                                  |
| `residentProfileSchema`  | The list item plus age, sex and home address                          |
| `residentIdParamsSchema` | `{ id }` route params for one resident                                |
| `residentUpdateSchema`   | `PUT /residents/:id` body: every editable field, `null` where unknown |
| `residentEditSchema`     | Fields, old value, new value, user, and date & time of editing        |
| `residentReportSchema`   | One report row on the profile                                         |
