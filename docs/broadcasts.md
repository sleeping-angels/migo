# Broadcasts

Lets responders send advisories to residents and track delivery (EP5).

- API: `apps/api/src/broadcasts/`
- Web: `apps/web/src/features/broadcasts/`
- Schemas: `packages/shared/src/broadcasts/`

## Endpoints

- `POST /broadcasts/advisories` (responders and admins): creates and sends an advisory, storing `title` separately from `messageBody` (the text residents receive). The dashboard resolves map selection, `targetHazards`, and `targetLandTypes` against barangays and sends the resulting `targetBarangayIds`; active filters intersect, while multiple values within each classification filter match any selected value. With no classification filters and every barangay selected, it sends an empty `targetBarangayIds` to target the whole municipality, including residents without a recorded barangay. When a classification filter is active, residents without a barangay cannot match it. Every opted-in resident in the target gets a Messenger delivery record. Residents without a Messenger identity or inbound-message timestamp are recorded as `failed` without a send; messages older than 24 hours are recorded as `outside_window`.
- `POST /broadcasts/reach` (responders and admins): estimates who a broadcast would reach, without sending or recording anything. It takes the same `targetBarangayIds`, `targetHazards` and `targetLandTypes` as sending and returns `broadcastReachSchema`, counting the opted-in residents in the target as `reachable` (messaged the Page within 24 hours), `outsideWindow` (would be recorded `outside_window`) and `unreachable` (no inbound message, recorded `failed`). It uses the same target query and window check as sending, so the two can't drift.
- Queued deliveries are recovered from their persisted records when the API starts. If the process stops after Messenger accepts a send but before its status is saved, recovery may retry that delivery.
- `GET /broadcasts/advisories` (alias `/broadcasts/advisories/recent`): the five most recently sent advisories, newest first, as `broadcastSummarySchema`. Each carries `deliveries`, its `BroadcastDelivery` count per status. Needs a responder or admin.
- `GET /broadcasts/:id` (responders and admins): one sent broadcast (advisory or survey) with its sender, target barangays and hazard/land-type filters, every delivery's resident, barangay, channel, status and sent time, plus delivery counts by status. Survey details also include options, response counts, recorded answers and residents without a response. Returns 404 when no sent broadcast has that ID and 400 for an invalid ID.
- `PATCH /broadcasts/:id/publish` (responders and admins): sets `isPublished` on an advisory and returns the updated detail. Unpublishing changes only the flag. Returns 404 for surveys, because only advisories are public.
- `GET /advisories` (anonymous): one page of sent, published advisories, newest first, as `publicAdvisoryPageSchema`; `page` defaults to 1 and `barangay` filters by a barangay ID. An advisory with no target barangays is municipality-wide and matches every filter. Surveys, unpublished advisories and resident data never appear.
- `GET /advisories/:id` (anonymous): one sent, published advisory as `publicAdvisorySchema`, or 404 when it is missing, unpublished or a survey.
- `POST /broadcasts/:id/responses/:responseId/escalate` (responders and admins): accepts the report details from the dashboard's New report dialog and creates a report linked to that response in one transaction. The responder, resident and source channel come from the session and response; omitted barangay, location text and incident time use the response context.

## Public site

- `/advisories`: published advisories, newest first, paginated 10 per page and filterable by barangay.
- `/advisories/:advisoryId`: one published advisory, with its own title, description and link preview. The build also prerenders each advisory's HTML from `VITE_API_URL` so link scrapers that don't run JS see it.

## Dashboard

- `/dashboard/broadcasts`: compose an advisory or check-in survey, choose whether an advisory is published on the public site (on by default), and list recent broadcasts. Below the target, the compose screen shows the reach estimate for the current target, updated as the target changes.
- `/dashboard/broadcasts/:broadcastId`: broadcast message, sender, sent time, selected target, delivery counts, and a delivery table searchable by resident and filterable by status. Advisories show their published state and a button to publish or unpublish. Surveys show results and delivery outcomes; escalating an answer opens the New report dialog with response time and barangay prefilled so responders can configure the report before saving it.
- `/dashboard` (home): `RecentBroadcasts` lists the recent advisories with their nonzero delivery counts; each opens its page.
