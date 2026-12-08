# Feedback

Tells residents their report landed and lets them follow it (EP2).

- API: `apps/api/src/feedback/`
- Web: `apps/web/src/features/feedback/`
- Shared: `packages/shared/src/feedback/`

## Endpoints

- `GET /feedback/status/:token` (public): the report as `reportStatusViewSchema`, for `/status/:token` (FR13). It carries only the status, `cancelledByResident`, the incident type, the barangay, `submittedAt`, `updatedAt` and `history`, each status the report moved to from its `report_edit` rows, oldest first. Never add personal details, the description or the location (NFR3). A malformed token is a 400 and an unknown one a 404. Rate limited per IP to 30 a minute and 300 an hour, so tokens can't be tried in bulk.

## Chat confirmation

`FeedbackService.confirmReport(reportId)` returns the reply intake sends when a resident confirms a chat report at the review card (FR11): `CONFIRMED_REPLY`, the report's status link (`statusUrl`, on `WEB_URL`) and `InfoService.emergencyLine()`, the hotline with the saved office name and phone that every feedback message ends with (NFR5). Intake sends it with its own quick replies. The `/report` form shows the same link and hotlines on its success screen ([intake.md](intake.md#from-the-report-form)).

## Status replies

`FeedbackService.statusReply(residentId)` answers a resident who asks how their report is going (FR12): their newest report in any status, as its status in words (`STATUS_COPY`), its link and the hotline, or `NO_REPORT_REPLY` and the hotline when they have none. Intake sends it for the "Check status" quick reply and for a first message classified as `status` ([intake.md](intake.md#classifying)).

## Status messages

`ReportsService.changeStatus` and `undoStatusChange` call `FeedbackService.statusChanged(reportId, from)` after their commit (FR12). It waits out `UNDO_STATUS_GRACE_SECONDS` (10) before telling the resident, restarting the wait on each new change while keeping the status from before the first. Then it rereads the report and sends only if the status still differs, so a move undone in time, or moved back, sends nothing, and quick moves send one message. The message is the status in words (`STATUS_COPY`), the status link and the hotline.

Only residents with a Messenger identity who messaged within Meta's 24-hour window (`resident_channel.last_inbound_at`, `MESSAGING_WINDOW_MS`) are messaged; the rest are skipped without contacting Meta and follow the status page. `/report` residents have no channel, and Web Push is Stretch. A resident's own cancel sends nothing, since chat already answers it. Waits live in memory, so a restart during one drops that message. A failed send is logged, never thrown.

## Dashboard

None. Public page: `/status/:token`, `StatusPage`. It reads `feedbackQueries.status(token)` (null for a malformed or unknown token, which shows "Report not found") and refetches every minute while open. Beside the title, "Checked just now" (then "Checked 2 minutes ago", ticking every 10 seconds) and a Refresh button show the status is current and check it again on tap. It shows the status badge, a line on what the status means, the steps from received to handled with when each was reached, the barangay, when the report was submitted and last updated, and the tracking code. A cancelled or invalid report shows only its line. `HotlineButtons` sits below either way.

`TrackReportForm`, on the resident home, opens that page from a tracking code or a pasted status link (`lib/tracking-code.ts` pulls the token out).
