# Triage

Lets responders review reports, correct what intake parsed wrong and move them through their lifecycle (#39).

- API: `apps/api/src/triage/`
- Web: `apps/web/src/features/triage/`
- Schemas: `packages/shared/src/triage/`

## Endpoints

All need a signed-in responder or admin (`@Roles` on the controller, #41); any other role gets 403.

- `GET /triage/reports`: every report the query matches as a `reportFeedItemSchema`; with no query, all of them, newest first (the map and the home read it that way). The query is `reportListQuerySchema`: `search`, `sort` (`received`, `severity` or `type`), `dir`, and the filters `type` (an incident type code), `severity`, `status` (a status, or `open`), `barangay` (a name) and `received` (`today`, `7d` or `30d`); an unknown key or value is a 400. Searching, filtering and sorting run in SQL. `search` matches the incident type name, first message, barangay name, location text or resident name. Reports without a severity or type sort last either way, and ties are newest first. `open` and `today` follow the same rules as the summary's counts. Each item carries `firstMessage`, the text of the message the report came from, for the feed card, `creator`, the responder who logged it from the dashboard (null for resident reports), and `cancelledByResident`, true when the resident cancelled it from chat ([intake.md](intake.md#review-card)). `StatusBadge` then reads "Cancelled" instead of Invalid, with "Cancelled by the resident from chat" on hover.
- `GET /triage/reports/page`: one page of the same list as `reportPageSchema` (`items`, `page`, `pageSize` of 25, and `total`, which counts every match), for the feed and table. Takes the list's query plus `page` (1 by default).
- `GET /triage/reports/summary`: counts for the dashboard home as `reportSummarySchema`. A report is open while `pending`, `validated` or `dispatched` (`openReportStatusSchema`); `openByStatus` and `openBySeverity` count open reports (severity `unrated` when none is set), and `newToday` counts reports of any status created since midnight Philippine time (UTC+8). Declared before `:id`.
- `GET /triage/reports/attention`: open reports that need a responder now, as `attentionQueueSchema`: `total` flagged and the three most urgent (most severe first, then oldest). Each carries its `reasons`: `urgent` (critical or high, not dispatched), `waiting` (pending over 30 minutes), `incomplete` (no type or severity) and `unsure` (pending, with a parse confidence under 0.5).
- `GET /triage/reports/response-times`: `responseTimesSchema`, the median minutes from report to validated (`toValidate`), validated to dispatched (`toDispatch`) and report to dispatched (`toHelp`), from the `ReportEdit` status rows; a step that was undone doesn't count, and its redo does. Each has `minutes` for steps finished in the last 7 days and `previousMinutes` for the 7 before, null without data.
- `GET /triage/reports/trends?range=7d`: `reportTrendsSchema` for the trend charts (#64). `range` is `24h`, `7d` (default), `30d` or `90d`; 400 otherwise. Counts reports created in the range, except invalid ones: `overTime` per hour (24h) or Philippine day, with empty periods, `bySeverity`, `byType` (each with its `incidentType` code and name, null for unclassified) and the top eight `byBarangay`.
- `GET /triage/reports/:id`: one report as `reportDetailSchema`; 400 for a malformed ID, 404 when no report has it. Unlike a feed item, it carries the resident's contact number, `anyoneHurt`, the victims (removed ones hidden), the conversation (oldest first), `edits` (newest first, with the responder, null for the resident's own), `intakeOpen` and `locationOutsideMiagao`. The last is true when the report has a point that no barangay's boundary covers, worked out on each read with the same `ST_Covers` check as `BarangayService.findContaining`, so it follows a corrected pin or boundary without a stored column; the quick view and the full page then show an "Outside Miagao" badge beside the location. Keep it off public pages.
- `PATCH /triage/reports/:id`: corrects fields and victims as `reportCorrectionSchema`; returns the report detail. See [Corrections](#corrections).
- `POST /triage/reports/:id/status`: `{ status }` moves the report one step along its lifecycle; returns the report detail, or 409 for a move the lifecycle doesn't allow.
- `POST /triage/reports/:id/status/undo`: `{ from, to }` names the move to reverse; returns the report detail, or 409 once it can't be undone. See [Corrections](#corrections).

## Feed queries

`TriageRepository` holds the projection the list and the detail share: `reportColumns` hides internal links and the tracking token, and `reportRelations` adds the incident type and barangay. `ReportsService` exposes `findFeed()`, `findFeedItem(id)` and `findDetail(id)`; intake uses `findFeedItem` to push `report:created`. `ReportInsightsService` holds the dashboard home's counts and rules; times of day are Philippine time (UTC+8).

`parse_confidence` and `message.attachments` are `jsonb`, so `checkConfidence` and `checkAttachments` validate them against `parseConfidenceSchema` and `messageAttachmentsSchema` and return null for a value of the wrong shape instead of failing the response.

## Corrections

Every write runs in one transaction that first locks the report row (`SELECT … FOR UPDATE`), so two responders saving at once queue and each `report_edit` row records the value it really replaced. After commit, `report:updated` goes to every dashboard. The responder comes from the session, never the body. Other modules push the same event through `publishResidentChanged(residentId)` when something the feed shows about a resident changes, for each of their pending reports.

- **Fields** (`PATCH`): only fields sent change; `null` clears one. Each changed field is one `report_edit` row with the column name and the column's old and new values (IDs, enum values, ISO dates, `{ lng, lat }`). Unchanged fields write nothing, so saving twice logs once. The detail returns `incidentTypeId` and `barangayId` edits as names.
- **Victims**: `victims` is the whole list after the edit. A victim with an `id` is updated if it changed, one without is added, and one left out is retired through `victim.removed_at`, never deleted. Each is one `field: 'victim'` row holding the victim, `null` on the side where it didn't exist. An ID from another report is a 400.
- **Changed since loaded**: every `PATCH` carries the `updatedAt` the form loaded. If the locked row's `updatedAt` differs, another responder, a status change or intake wrote since, and the save gets a 409 instead of replacing their work.
- **References**: a new `incidentTypeId` must be an active type and a new `barangayId` must exist; otherwise 400.
- **Intake still open**: while the report is `pending` and the resident messaged about it within `OPEN_REPORT_MINUTES`, field edits get a 409 so intake's next answer can't overwrite them (`intakeOpen` in the detail).
- **Status** (`POST …/status`): `REPORT_STATUS_TRANSITIONS` is the data model's lifecycle; no step is skipped, and only an undo goes back. The first move out of `pending` sets `reviewed_by`. Once a move settles, the resident is messaged on Messenger ([feedback.md](feedback.md#status-messages)). Validating is allowed while intake is open; intake only continues `pending` reports, so the resident's next message then starts a new report.
- **Undo** (`POST …/status/undo`): reverses the report's latest `report_edit` row when it's the status move the body names (`from` → `to`, so an older toast can't undo a newer move) by the same responder, less than `UNDO_STATUS_GRACE_SECONDS` (10) old by the database's clock, and the report is still in that status; otherwise 409. The undo is its own `status` row (e.g. dispatched → validated), so the history keeps both. Undoing back to `pending` clears `reviewed_by`. Field edits have no undo.

On the full report page, the Details card's pencil opens `EditReportDialog`, the same fields as New report (reused from `@/features/intake`), and sends only what the responder changed, compared with the report as it was when the dialog opened. It is disabled while `intakeOpen`; the detail refetches every minute while it is, so the pencil enables once the window closes. Changing "Anyone hurt?" away from Yes removes the victims. `ReportStatusActions` shows a button per legal next move; Validate and Mark invalid ask first in an alert dialog. After every move, `useMoveStatus` shows a toast with Undo for `UNDO_STATUS_SECONDS` (5); the server allows twice that for the request's trip. The History sheet lists `edits` in words, naming the resident for an edit without a responder.

## Dashboard home widgets

Triage exports these widgets for `/dashboard`:

- `ReportStats`: open reports (split by status), new today, pending review and critical, from `reportQueries.summary()`, each with a line saying what it counts. Critical turns red above zero. Each card opens `/dashboard/incidents` filtered to what it counts: `?status=open`, `?received=today`, `?status=pending` and `?status=open&severity=critical`.
- `ReportQueue`: two tabs. Needs attention lists `reportQueries.attention()` with each report's reasons in plain words; Latest lists the four newest from `reportQueries.feed()` (sharing the incidents page's cache). The attention query refetches every minute, since a report joins it by aging past 30 minutes with no event. Rows open the quick view at `/dashboard/incidents?report=<id>`, and a report under five minutes old reads New.
- `ResponseTimes`: the typical (median) time from report to confirmed, confirmed to help sent and report to help sent, with the change from last week.
- `ReportTrends`: the Trends section (#64): reports over time stacked by severity, and by severity, incident type and barangay, as shadcn charts colored with the report state tokens. The caller owns the range; the home keeps it in `?range=` (7 days when absent), and the last range's charts stay up while the next loads.

Each has its own loading, empty and error state. `useReportLiveUpdates()` refetches every report query on `report:created` and `report:updated`, and after the socket reconnects. It also sounds an alert (`playReportSound`, synthesized with Web Audio, so there's no audio file), so responders notice reports when they aren't watching the feed: a two-note chime on `report:created`, and three sharp beeps instead when a pending report is critical. Chat reports usually get their severity after they're created, so `report:updated` is checked too, and the beeps play when a report turns critical: it compares the severity with the one last seen in an event or the report caches, so a report already critical when the page loaded stays quiet. Critical reports past pending stay quiet, since a responder has already taken them up, and so do reports the signed-in responder logged. Browsers keep both silent until the responder has interacted with the page. `DashboardLayout` calls it once, so every dashboard page that shows reports (home, incidents, full report, map) stays current without a refresh.

## Incidents workspace

`/dashboard/incidents` follows the wireframe's Incident Feed: report cards on the left, and a quick view of the selected report's chat and details beside them. Selecting a card sets `?report=<id>` and stays on the same route, as the sitemap asks; a refresh or shared link keeps the selection. With none selected, both panes prompt to select a report. The message box is shown disabled until its feature exists. A `<LiveStatus />` badge in the toolbar says whether the feed updates by itself, and a card for a report under five minutes old reads New (`isNewReport`, the same rule as `ReportQueue`).

`?view=table` (the Table tab) shows the same reports as a table: type, message, barangay, severity, status, source, victims, received and reporter, one page at a time; it scrolls sideways on narrow screens. Clicking a row sets `?report=<id>` and opens the same quick view in a sheet from the right (`QuickViewSheet`, 60% wide). The sheet is non-modal with no backdrop, and a click outside doesn't close it, so responders can click other rows to switch reports; its close button or Escape drops `?report`. On a phone the table stays full width and a row opens the full report page. `?report` survives tab switches, so the same report stays open in the other views.

`?view=board` (the Board tab) groups the same reports into one column per status, in lifecycle order (pending, validated, dispatched, resolved, closed, invalid), each headed by its status badge and the number of cards it shows; a status with none still gets its column. A card shows the type, New, severity, the first message on one line, the location and the received time, and within a column cards follow `?sort`/`?dir`. The columns scroll sideways on every screen. Clicking a card opens the same quick view sheet as a table row, over the full-width board, or the full report page on a phone. Dragging a card (`@dnd-kit/core`) moves its report: while dragging, only the columns the lifecycle allows light up and accept it, the others fade, and closed and invalid cards don't drag: they stay plain links, with no drag attributes for screen readers to announce. A drop asks nothing; the card moves once the API saves it, then the same Undo toast as the full page appears. A drag starts after 8px, so a click still opens the quick view. From the keyboard, Space picks a card up, the arrow keys jump between legal columns, Space drops and Escape cancels; Enter still opens it. Phones don't drag.

The API searches, filters and sorts the reports, so all three views share one set of rules, and the loading, empty and error states. The feed and table read `reportQueries.page()`, 25 reports at a time: a line under the list says which ones are shown and how many match, with Previous and Next once there is more than one page, and the page is kept in `?page=` (absent on the first). The board reads `reportQueries.list()`, every match with no pages, since its columns need them all. Changing the view, search, sort or a filter goes back to the first page. The previous results stay on screen while the next load. The search box is sent 300 ms after typing pauses and matches the type, first message, barangay, location text or resident name; its text is not kept in the URL.

Sorting lives in the URL as `?sort=received|severity|type&dir=asc|desc`, newest first by default, so a refresh or shared link keeps it. The toolbar's Sort menu and the table's Type, Severity and Received headers both write it, and the API applies it to every view. Severity sorts by urgency (low < moderate < high < critical), and reports with no severity or type go last either way. Tabs and the Sort menu keep the other params.

Filters live in the URL too, one value each: `?type=<incident type code>`, `?severity=`, `?status=`, `?barangay=<name>` and `?received=today|7d|30d`. `status=open` stands for pending, validated and dispatched (`openReportStatusSchema`). `today` starts at midnight in the Philippines (`startOfPhilippineDay` in `@repo/shared`, the same function the home's New today count uses), and `7d` and `30d` count back from now. A report must pass every filter that is set, and one missing the field a filter asks for doesn't pass. The toolbar's Filter button opens a popover with a searchable picker (`Combobox`) per filter and shows how many are set; a pick applies at once, a picker's own clear button unsets that filter, and Clear unsets them all. Type offers the active incident types (`intakeQueries.incidentTypes()`) and Barangay all 119 barangays (`geoQueries.barangays()`), plus the URL's value if the list lacks it. Filters apply to all three views, so the board keeps its six columns and the excluded ones are empty. When nothing matches and a filter is set, the list says so and offers Clear filters.

The quick view's header links to `/dashboard/incidents/:reportId`, the full report page (responders and admins): details, victims, location, messages, edit history and referrals. Status actions, Edit details and the edit history work there ([Corrections](#corrections)); the quick view stays read-only. Replies (#12), the map (#66) and referrals (#63) are shown disabled or as placeholders. A breadcrumb leads back to the feed.

The chat pane labels messages by `direction` and `sender_id`: inbound is the resident, outbound with a sender is a responder, outbound without one is the bot.

The incidents page reads the list with `reportQueries.page()` or `reportQueries.list()`, the map and the home read all of it with `reportQueries.feed()`, and each report comes from `reportQueries.detail(id)`. Invalidating `reportQueries.all()` refreshes them all, including open reports.

## Contracts

| Schema                      | Shape                                                    |
| --------------------------- | -------------------------------------------------------- |
| `reportFeedItemSchema`      | A report as the feed lists it (defined with intake's)    |
| `reportDetailSchema`        | One report as a responder reviews it                     |
| `reportIdParamsSchema`      | `{ id }` route params for one report                     |
| `reportEditSchema`          | One `report_edit` row as the history shows it            |
| `reportCorrectionSchema`    | `PATCH` body: the fields and victims to correct          |
| `reportStatusChangeSchema`  | `{ status }` for the status route                        |
| `REPORT_STATUS_TRANSITIONS` | Each status and the statuses it may move to              |
| `reportSummarySchema`       | Open report counts and new reports today                 |
| `openReportStatusSchema`    | The statuses that count as open                          |
| `attentionQueueSchema`      | Open reports that need attention, with their reasons     |
| `responseTimesSchema`       | Median minutes per step, this week and last              |
| `reportTrendsSchema`        | Report counts over a `trendRangeSchema` range            |
| `messageAttachmentsSchema`  | `message.attachments`, reduced to each attachment's type |
