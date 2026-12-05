# Broadcasts

Lets responders send advisories to residents and track delivery (EP5).

- API: `apps/api/src/broadcasts/`
- Web: `apps/web/src/features/broadcasts/`
- Schemas: `packages/shared/src/broadcasts/`

## Endpoints

- `POST /broadcasts/advisories` (responders and admins): creates and sends an advisory. `targetBarangayIds` optionally narrows by map-selected barangays; `targetHazards` and `targetLandTypes` optionally narrow by the barangay database's hazard classifications and coastal/upland flags. Active filters intersect, while multiple values within each classification filter match any selected value. Empty filters target the whole municipality. Only opted-in Messenger residents with a recorded inbound message are eligible.
- `POST /broadcasts/:id/resend` (responders and admins): creates a new advisory with the original message and saved target filters, then sends it using current opt-in and messaging-window eligibility. The original delivery history is unchanged; the new send has its own broadcast and delivery counts. Historical incident-type targets cannot be resent.
- `GET /broadcasts/advisories` (alias `/broadcasts/advisories/recent`): the five most recently sent advisories, newest first, as `broadcastSummarySchema`. Each carries `deliveries`, its `BroadcastDelivery` count per status. Needs a responder or admin.
- `GET /broadcasts/:id` (responders and admins): one sent advisory and its delivery counts. Returns 404 when no sent advisory has that ID and 400 for an invalid ID.

## Dashboard

- `/dashboard/broadcasts`: compose an advisory and list recent ones.
- Each recent advisory can be resent; the new send appears separately with its own delivery counts.
- `/dashboard/broadcasts/:broadcastId`: advisory message, sender, sent time, and counts by delivery status.
- `/dashboard` (home): `RecentBroadcasts` lists the recent advisories with their nonzero delivery counts; each opens its page.
