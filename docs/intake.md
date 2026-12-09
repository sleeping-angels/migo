# Intake

Turns resident messages and form answers into reports.

- API: `apps/api/src/intake/`
- Web: `apps/web/src/features/intake/` (`/report`)
- Shared: `packages/shared/src/intake/`

## Creating a report

`IntakeService` is the only way to create a report: `receiveMessage` for chat messages, `createDashboardReport` for responders, `createWebReport` for the public form and `createReport` for everything else.

### From a chat message

```ts
const { reportId, created } = await this.intake.receiveMessage({
  residentId,
  messageId,
  channel: 'messenger',
});
```

The first message creates a `pending` report unless it is a question about MDRRMO, which the info module answers instead (see [info.md](info.md#chat-answers)), and the classifier says so within `INTENT_DEADLINE_MS` ([Classifying](#classifying)). Otherwise it creates the report straight away, so it reaches the feed even if the resident stops replying (US40). Later messages are linked to the same report while it's open: still `pending`, on the same channel, and the resident messaged about it in the last `OPEN_REPORT_MINUTES` (30). After that, the report the resident last wrote about stays theirs for `REPORT_CONTEXT_HOURS` (12), whatever its status, unless it was resolved, closed or cancelled ([Recent report](#recent-report)). A per-resident lock makes a burst of messages open one report.

Pass `newReport: true` to start a report even when one is open. The old report stops taking messages, since only the report holding the resident's latest message is open.

`report:created` is emitted only when `created` is true.

`ChatIntakeService` registers this as a `ChannelsService.onMessage` handler, so every resident message goes through it. A resident who hasn't seen the privacy notice gets it before any reply ([residents.md](residents.md#privacy-notice)).

### From the dashboard

`POST /intake/reports` (responders and admins) logs a phone or radio report (FR38). The body is `dashboardReportInputSchema`. The report gets `source_channel` `dashboard`, the signed-in responder as `created_by` and no resident, and the route returns `{ id }`. `GET /intake/incident-types` (public) lists the active incident types for both forms.

The dashboard header's New report button opens the form from any page and, once saved, opens the report in the feed. Its location comes from geo's `LocationPicker` with the barangay select (see [geo.md](geo.md#location-picker)).

### From the report form

`POST /intake/web-reports` is public and files a report from `/report` (FR39), for residents without Messenger. The body is `webReportInputSchema`: the dashboard fields without the incident time, plus a required `contactNumber` (PH mobile, `contactNumberSchema`) and an optional `isProxy`, which the form asks as "Did this happen to you?". The report gets `source_channel` `web` and a new resident holding the number, created through `ResidentsService.createResident` in the report's transaction, with `privacy_notice_at` set since the form shows the privacy notice ([residents.md](residents.md#privacy-notice)). Residents are never matched by number, so typing someone else's number can't add a report to their profile. A pinned point with no barangay gets the barangay it falls in. The form's severity is optional and only a starting point: the derived floor can raise it ([Severity](#severity)). The route returns `{ trackingToken }`.

It's rate limited per IP to 5 a minute and 30 an hour (429 over that), loose enough for residents behind one carrier or barangay hall IP. The page uses geo's `LocationPicker` like the dashboard form, and after sending shows the `/status/:token` link, the tracking code and the hotlines.

## Chat flow diagram

`CHAT_FLOW` (`packages/shared/src/intake/chat-flow.ts`) describes the conversation below for responders: its steps, what MIGO says and offers at each, and the moves between them. The Help page draws it ([admin.md](admin.md)). Update it in the same PR as a change to the conversation. `apps/api/src/intake/chat-flow.test.ts` fails when a step's quoted text or buttons differ from what chat sends, and the shared test when a move names an unknown step or a step can't be reached. The moves themselves aren't checked against the code.

## Questions

After the first message, the bot asks for the details the report still lacks, one at a time, in `INTAKE_FIELDS` order:

```mermaid
flowchart TD
    A(["Resident message"]) --> CS{"'Check status'?"}
    CS -->|Yes| ST["Status of the latest report (feedback)"]
    CS -->|No| NR{"'New report'?"}
    NR -->|Yes| DESC["Ask what happened"] -.->|"Next message"| NEW["Start a new report"]
    NR -->|No| O{"Open report?"}
    O -->|Yes| M{"Fields missing?"}
    O -->|No| Q{"A question?"}
    Q -->|Yes| INFO["Answer it (info)"]
    Q -->|"About their report"| ST
    Q -->|"A greeting, nothing to report"| HI["Greet"]
    Q -->|No| NEW
    NEW --> ACK["receivedReply"] --> PF["Fill from the classifier"] --> M
    M -->|"Yes, just created"| ASK["Ask first missing field"]
    M -->|"Yes, mid-intake"| ANS{"Message fits<br/>that field?"}
    ANS -->|Yes| SAVE["Save answer"] --> M2{"Any left?"}
    ANS -->|No| NI{"Another incident?"}
    NI -->|Yes| NEW
    NI -->|No| P{"Classified, fills<br/>a missing field?"}
    P -->|Yes| M2
    P -->|No| RETRY["retry + same question"]
    M2 -->|Yes| ASK
    M2 -->|No| REV["Review card"]
    M -->|No| NI2{"Another incident?"}
    NI2 -->|Yes| NEW
    NI2 -->|No| FU["FOLLOW_UP_REPLY + FINISH_CHOICES"]
```

| Field           | Asked as                                                       | Answer                                                                    |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `incidentType`  | What happened?                                                 | Tap or type an active incident type's name or code                        |
| `barangay`      | Where is it?                                                   | Home (`isHome`), a barangay name (`findByName`), else geocoded (below)    |
| `contactNumber` | What number can responders call you on?                        | PH mobile, found in the text (`findContactNumber`); saved on the resident |
| `anyoneHurt`    | Is anyone hurt?                                                | Yes, No or Don't know (`parseAnyoneHurt`)                                 |
| `victims`       | Per person, see below                                          | Tap or type each detail, or "Don't know"                                  |
| `isProxy`       | Did this happen to you, or are you reporting for someone else? | "It happened to me" or "For someone else" (`parseIsProxy`)                |

A reply to Where that only says the resident's home ("sa bahay ko", "di sa balay", "my house") takes the profile's address, barangay and point, there and as an edit on the review card. `isHome` matches it by words, since the reply is short. With no address on the profile, chat sends `NO_HOME_RETRY` and asks for the barangay, without reading the reply as a description or correction.

Where and the contact number are the two questions a resident may be unable to answer: a passer-by may not know the barangay, and not everyone has a number to give. Their retry offers a way past (`Question.skip`): "Don't know" for Where and "No number" (`NO_NUMBER`) for the contact number, also typed ("ambot", "wala"). Taken, the field stays empty and the report moves on; the review card shows "Not given", and Confirm works as usual. Skips live in thread state (`IntakeState.skipped`), keyed by report, so the next report asks again.

Severity is never asked: a resident in an emergency shouldn't have to judge it, and many are obvious from the type. It's derived instead ([Severity](#severity)).

A proxy or witness report stays under the sender, who is the one responders call back; `is_proxy` only marks it as about someone else, and the people hurt are recorded as victims without names. `is_proxy` is null until the sender says; responders can set it when correcting a report.

### States

A resident's chat with one report moves through these states:

```mermaid
stateDiagram-v2
    state "No open report" as NoReport
    state "Asking a field" as AskingField
    state "Asking about a person" as AskingPerson
    state "Review card" as Card
    state "Picking a field" as PickField
    state "Editing a field" as EditField
    state "Cancel? (before Confirm)" as CardCancel
    state "Confirmed" as Confirmed
    state "Cancel? (after Confirm)" as ConfirmedCancel

    [*] --> NoReport
    NoReport --> NoReport: A question, answered by info
    NoReport --> NoReport: Asks about their report, answered by feedback
    NoReport --> NoReport: Cancel report, nothing pending
    NoReport --> ConfirmedCancel: Cancel report, a quiet report still pending
    NoReport --> NoReport: A greeting, or nothing to report, greeted
    NoReport --> AskingField: Any other message starts a report
    NoReport --> Card: The classifier filled every field
    AskingField --> AskingField: Answer saved, or asked again
    AskingField --> AskingPerson: Yes to anyone hurt
    AskingField --> Card: Nothing missing
    AskingPerson --> AskingPerson: Next detail, or Yes to anyone else
    AskingPerson --> AskingField: No one else, a field missing
    AskingPerson --> Card: No one else, nothing missing
    Card --> Card: A correction, applied
    Card --> Card: Anything else, kept as a detail
    Card --> PickField: Edit
    PickField --> EditField: A field
    PickField --> Card: A correction, applied
    EditField --> Card: Answer or correction saved
    EditField --> AskingPerson: Changed to Yes to anyone hurt
    Card --> CardCancel: Cancel
    AskingField --> CardCancel: Cancel
    AskingPerson --> CardCancel: Cancel
    CardCancel --> Card: No
    CardCancel --> AskingField: No, a field missing
    CardCancel --> AskingPerson: No, asking about a person
    CardCancel --> NoReport: Yes
    Card --> Confirmed: Confirm
    Confirmed --> Confirmed: Any message, kept as an update
    Confirmed --> ConfirmedCancel: Cancel report
    ConfirmedCancel --> Confirmed: No
    ConfirmedCancel --> NoReport: Yes
```

Two transitions leave every state and are left out above. "New report" asks what happened, and the next message starts a new report and its questions. The report closing (30 minutes without a resident message, or a responder moving it out of `pending`) returns to No open report; within 12 hours, the next message still goes on it unless it's another incident ([Recent report](#recent-report)). Yes to cancelling leaves the report either way: it's marked `invalid` if still `pending`, and was otherwise already taken up by a responder.

Most states aren't stored. Each is read from the report or the Chat SDK thread state (`IntakeState`) when a message arrives:

| State                           | Known from                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| No open report                  | `findOpenReport` finds none: no `pending` report with a resident message on the channel in 30 minutes |
| Asking a field                  | The first of `missingFields`                                                                          |
| Asking about a person           | `IntakeState.victim` for this report                                                                  |
| Review card, picking, editing   | `IntakeState.review` for this report, `step` `card`, `pick` or `edit` (with its `field`)              |
| Cancel? (before, after Confirm) | `IntakeState.review` for this report, `step` `cancel`, with `confirmed` after Confirm                 |
| Confirmed                       | Nothing missing and no review state                                                                   |

Thread state belongs to one report, so state left from an older report is ignored. If it expires, the conversation falls back on the report: a person half asked about is asked over, and a report at the card counts as confirmed. A report never confirmed still stands in the feed.

### People hurt

After a Yes, `victims` is missing until the report has a victim. Chat then asks about each person in turn, from `VICTIM_STEPS`:

```mermaid
flowchart TD
    S["Is the person male or female?<br/>Male · Female · Don't know"] --> A["About how old are they?<br/>Child · Adult · Senior · Don't know, or typed"]
    A --> C["How are they hurt?<br/>Bleeding · Can't breathe · Unconscious · Broken bone · Burns · Can't walk · Don't know, or typed"]
    C --> SAVE["Save the victim"] --> E{"Is anyone else hurt?<br/>Yes · No"}
    E -->|Yes| S
    E -->|No| NEXT["Next missing field"]
```

Age is stored as a range (`parseAgeRange`). Answers can be typed in English, Tagalog or Hiligaynon, with numbers as digits or words ("eighteen", "disiotso", "labing-anim"); every form is listed in `AGE_RULES` (`packages/shared/src/intake/age.ts`).

| Answer                                   | `ageMin`   | `ageMax`   |
| ---------------------------------------- | ---------- | ---------- |
| "18", "about 18", "18 years old"         | 18         | 18         |
| "60-70", "60 to 70", "between 60 and 70" | 60         | 70         |
| "60s"                                    | 60         | 69         |
| "early 60s", "mid-60s", "late 60s"       | 60, 64, 67 | 63, 66, 69 |
| "60+", "60 and above", "at least 60"     | 60         | null       |
| "over 60", "more than 60", "lampas 60"   | 61         | null       |
| "under 18", "below 18", "wala pang 18"   | 0          | 17         |
| "18 and below", "up to 18", "18 pababa"  | 0          | 18         |
| "6 months", "2 weeks", "apat na buwan"   | 0          | 0          |
| Child (or "kid", "bata")                 | 0          | 17         |
| Adult (or "grown up", "tito", "tita")    | 18         | 59         |
| Senior (or "lolo", "lola", "matanda")    | 60         | null       |
| Don't know                               | null       | null       |

`formatAgeRange` shows it as "18 years old", "60-69 years old", "60+ years old" or "Under 18".

Each answer goes into a `VictimDraft` in the Chat SDK thread state (`IntakeState.victim`), and the person is saved as a victim after their condition. A draft holds its `reportId`, so one left from an older report is ignored. If the draft expires mid-person, the next message starts that person over. Answers about a person run under a per-report advisory lock (`IntakeService.withVictimLock`) that rereads the draft, so a quick second message ("Bleeding", then "from his head") stays on the report instead of saving the person twice.

Names are never asked for, and victims have no name field (FR9). A name typed anyway can only land in the condition.

### Location

The location answer is matched as a barangay name first (`BarangayService.findByName`), which sets only `barangay_id`. Otherwise it goes through `resolvePlace` ([geo.md](geo.md#resolving-a-place)), like every place a resident writes: a barangay the answer names ("Purok 3, Tacas"), else the barangay the geocoded point falls in. The text is saved as `location_text`, with the point as `location` only inside the barangay. An answer that resolves to no barangay gets the question again. Places the classifier reads and corrections (`correctPlace`) go through the same resolver. Messenger has no location sharing, so chat takes text only.

Each field's question, retry text, choices and answer parsing live in `QUESTIONS` (`apps/api/src/intake/questions.ts`); add a field there and to `INTAKE_FIELDS`. Apart from the person being asked about and the review card, no question state is stored ([States](#states)). Each follow-up message answers the first field still missing (`IntakeService.missingFields`), so a field filled any other way is never asked. Missing fields are rechecked after each answer, since one answer can add a question. An answer that doesn't fit gets the question again. After the last answer the bot shows the [review card](#review-card). Once it's confirmed, later messages stay on the report as updates (the victim's condition, say), and each gets `FOLLOW_UP_REPLY` with the `FINISH_CHOICES` quick replies, so no message goes unanswered.

### Review card

Once nothing is missing, the bot sums up the report (`formatReview`: what happened, where, anyone hurt with the number of people, contact number, who it happened to) with Confirm, Edit and Cancel. A report whose fields the classifier filled goes straight to it. Where the resident is on the card lives in thread state (`IntakeState.review`), keyed by report like the victim draft ([States](#states)); the texts and parsers are in `apps/api/src/intake/review.ts`. Confirm replies with `FeedbackService.confirmReport`: that the report reached MDRRMO, its `/status/:token` link and the hotline ([feedback.md](feedback.md#chat-confirmation)). `receivedReply`, the first reply, already ends with the hotline (`InfoService.emergencyLine()`).

- **Edit** asks the picked field with its usual question and parser, overwriting the old answer. A barangay given by name drops the old place and pin, which may lie outside it. Any other answer to Where is a place: it stays in the report's barangay unless the answer names another (`correctPlace`), and the pin is kept only when the place geocodes inside the barangay. One that neither names another barangay nor geocodes inside it is read as a correction first, so "baha pala" changes the type instead of becoming the place; if it changes nothing, it's kept as a landmark without a pin (`keepLandmark`), so "sa may sapa" (near the creek) is still taken. A malformed contact number gets its retry without being classified, since corrections never change it. "Anyone hurt" changed away from Yes retires the report's victims (`removed_at`), each with a `report_edit` row; changed to Yes, the bot asks about each person, then shows the card again.
- **Cancel** asks first, since one wrong tap could drop a real emergency. It works from any question too, not only the card (`isCancel`: "Cancel", "Cancel report", "kanselahin"); No goes back to the question the resident was on, or the card. `IntakeService.cancelReport` marks the report `invalid` only while it's still `pending`, with a `status` `report_edit` row whose `responder_id` is null (the resident), and emits `report:updated`. The feed shows it as cancelled by the resident (`cancelledByResident`). Once a responder has moved it on, the resident is told to call the hotline instead. A cancelled report is no longer open, so the next message starts a new report.
- **After Confirm**, the fields are the responders' to correct: the resident can't edit them, but anything they send stays on the report unless it's another incident ([Another report](#another-report)). They can still cancel while it's `pending` with the "Cancel report" quick reply (`CANCEL_REPORT_CHOICE`), since an emergency often ends after the report is sent. Replies after Confirm carry `FINISH_CHOICES`: "New report", "Check status" (`CHECK_STATUS_CHOICE`, answered at any step with the latest report's status, never classified, after the privacy notice), "Edit profile" and "Cancel report". Cancelling asks the same question; No keeps the report (`KEPT_REPLY`) without reopening the card. Anything else sent at that question is an update, answered with `FOLLOW_UP_REPLY`. Sent after the report went quiet (30 minutes without a message), the tap still asks to cancel it while it's `pending` (`IntakeService.reopenToCancel` files the tap under it, reopening it to chat); with no such report, it starts no report and gets `CANT_CANCEL_REPLY`.
- **Corrections in plain language**: text that isn't the step's answer, typed at the card, instead of a field to pick, or as an answer that doesn't fit the picked field, is read as a correction to any field (`ChatIntakeService.correctFromText`). It's classified like any message, Clairic first, with the report as context: the card, and an instruction to answer only the fields the message says were wrong, so new details ("may naipit pa") don't change the incident type. Clairic takes no context and reads the message alone; the Gemini fallback reads it. Clairic is often unsure of a place in correction phrasing (0.33 for "church" in "sa may church pala"), and such a message stays a detail; Edit's Where question takes it instead. Fields at or above `ACCEPT_CONFIDENCE` that differ from the report's are saved through `IntakeService.answer`: the incident type, the place and whether anyone is hurt, plus a severity only when it's higher. The card doesn't show severity, so a correction that only raises it stays a detail. The place follows `correctPlace`: a barangay counts only if the message names it, as for a first message; otherwise the place is a landmark in the report's barangay, since "church" alone geocodes to the town church in Igtuba. It replaces the old place, and keeps a pin only inside the barangay. People and the contact number are never changed this way; they go through Edit. The bot then lists what changed (`formatChanges`: "What happened: Fire → Flood") above the card, or above the questions about each person when the correction says someone is hurt. This is the one place a parse replaces an answer, because the resident sees the change before confirming. `parsed_automatically` and `parse_confidence` still describe the first message.
- Text the classifier can't use (failed, unsure, a question about MDRRMO or their report, or the same values) stays on the report as a detail, and the bot offers the step's choices again (`CARD_RETRY` at the card). Confirm, Edit, Cancel and field names are matched first and never classified, and nothing is read as a correction after Confirm.
- **Typed replies**: every tap is matched by `matchChoice`, which compares text through `normalizeReply` (lowercase, no punctuation or emoji, no "po"), so "Confirm po!" is Confirm. Common words count as a choice too: "ok", "oo", "sige" or "send" confirm the card (`parseReviewChoice`), and "oo", "sige" or "cancel" answer Yes at the cancel question (`parseCancel`). A whole message must match, so "may sunog, cancel" is never a command.

### Severity

Residents aren't asked how serious it is. `IntakeRepository` sets a resident report's severity whenever its fields change (created, answered, parsed, a victim added) to the highest of:

- its current severity, from the classifier or the report form
- the incident type's `default_severity`, set by admins ([admin.md](admin.md#incident-types)); fire is critical
- `high` once someone is hurt, and `critical` for a victim who is unconscious or can't breathe (`CRITICAL_CONDITIONS`, matched against chat's condition choices)

The rules are in `apps/api/src/intake/severity.ts` (`severityFloor`, `higherSeverity`). Severity only goes up, so a resident's later answer ("no one hurt after all") never lowers it; responders correct it. Whenever this raises it, `severity_estimated` is set, and the dashboard draws the badge dashed until a responder sets the severity in a correction or validates the report ([triage.md](triage.md)). Dashboard reports keep the responder's severity as entered.

### Another report

Sending "New report" (`NEW_REPORT_CHOICE`, tapped or typed) asks "What happened, and where?" (`DESCRIBE_ASK`) and files nothing yet, so no report is ever empty. `IntakeState.describe` holds when it was asked; the next message within `OPEN_REPORT_MINUTES`, other than a command, starts a new report through `receiveMessage({ newReport: true })`, even mid-intake, whatever the classifier reads it as. Its fields are saved as for a first message, and the bot asks what's still missing, skipping the contact number it already has. This lets one sender, such as a barangay official, report several incidents in a row.

Residents in a hurry often skip the tap, so a message on an open report can start one too. When it doesn't fit the question asked, or comes after the report is complete (no field missing), its classification also gets the open report (`IntakeService.openReportSummary`: type and barangay) and returns `newIncident`. A report with no type yet gets no such question, since there's nothing to compare to: a description sent instead of the type ("may sunog sa Tacas") fills the report. The message moves to a new report through `receiveMessage({ newReport: true })` only when `newIncident` is at or above `NEW_INCIDENT_CONFIDENCE` (0.85, a starting guess until labeled cases exist; stricter than for fields since splitting one incident is worse than missing a split), the intent isn't a sure `question` or `status`, and the message gives a type or place at `ACCEPT_CONFIDENCE`, since only those make an incident new. The new report fills from its fields, and the resident gets `SPLIT_REPLY` ("This looks like a different incident, so I started a new report.") before `receivedReply`, then the questions still missing, as "New report" would. Updates ("dako na ang kalayo") stay on the report. Taps and fitting answers are never classified, and neither are messages at the review card, where a different type is a correction. A split mid-intake leaves the old report with its missing fields, never reaching its review card. A wrong split is recoverable: responders mark the extra report a duplicate.

The message is filed under the open report before it's classified, then moved, so for up to the classifier's timeout it shows on the old report. Only the new report emits `report:created`; a responder with the old one open sees the message gone at their next refetch.

Answers go through `IntakeService.answer`, which emits `report:updated`. It, `saveParse` and `addVictims` write only while the report is `pending`: once a responder has moved it on, a late answer or parse is dropped and emits nothing, so it can't replace a correction. The contact number is saved on the resident through `ResidentsService.saveDetails` (see [residents.md](residents.md#details-from-residents)), so their next report skips it.

### Recent report

Past the open window, a message isn't a fresh start if the resident wrote about a report in the last `REPORT_CONTEXT_HOURS` (12) and it's still being handled (`IntakeService.recentReport`: the report their latest message is on, unless `resolved`, `closed` or `invalid`). It's classified against that report (`classifyOnReport`). A question, status check or profile change gets its usual answer, and another incident the classifier is sure of starts a new report. Anything else is filed under the report (`IntakeService.addToReport`):

- **Still `pending`**: the report is open to chat again, so the message is handled as part of it: an answer to its question, a tap on its card, or an update after Confirm.
- **Taken up by a responder**: the message is added to the report's chat without changing a field, so it can't replace a responder's correction. The bot sends `TAKEN_REPLY` with "New report" and "Check status", and `report:message` alerts the dashboard with the new-report chime ([triage.md](triage.md)).

"New report" always starts a new one.

### Profile

Sending "Edit profile" (`EDIT_PROFILE_CHOICE`, tapped or typed in any case) hands the chat to `ProfileChatService` (see [residents.md](residents.md#profile-in-chat)) at any point, without filing the message under a report. It's offered after Confirm and with answers to general and status questions. A message the classifier is sure (`ACCEPT_CONFIDENCE`) is a profile change ("bago na number ko") opens it too: as a conversation's first message, it starts no report; as a message that doesn't answer the current question, the report stays open and its questions resume after Done. After Confirm, each follow-up is classified too, so "my phone number is new" opens the profile instead of being only an update; it stays on the report either way. The intent's instructions say to choose `incident` when unsure, so "naaksidente tatay ko, bago number niya" stays a report. While `IntakeState.profile` is set, messages are profile answers; Done, or a typed "cancel", ends the profile at any question, and command words are never saved as the name. "New report", the "Cancel report" tap, text at the profile card that isn't a choice or a contact number, age or sex, and a profile untouched for `OPEN_REPORT_MINUTES` clear it, and the message is handled as usual, so an emergency is never read as a profile answer at the card. The name question takes almost any text, so its answer is classified first, and one the classifier is sure is an `incident` of a type it's sure of ("may sunog sa Tacas") is handled as usual too. A bare place reads as an incident, so the address question's answer is never classified: it's always the address. Opening the profile while the open report is still being asked about or is on its review card keeps it in `IntakeState.resume`, since a report the profile completed (the contact number was the last answer) can't otherwise be told from a confirmed one. After Done, that report gets its next question or its review card, prefixed with `PROFILE_SAVED_REPLY`; leaving the profile any other way shows the card on the next message. After Done with a confirmed report open, the reply offers "New report", "Edit profile" and "Cancel report"; with none, "New report" and "Edit profile".

### From known fields

```ts
const { id, trackingToken } = await this.intake.createReport({
  residentId,
  sourceChannel: 'messenger',
  incidentTypeId,
  barangayId,
  messageIds: [messageId],
  parsedAutomatically: true,
  parseConfidence: confidenceOf(parsed),
});
```

It validates the input against `reportInputSchema`, then in one transaction:

1. inserts a `pending` report and its victims
2. links `messageIds` to the report; throws if any isn't the resident's

It then emits `report:created` to the dashboard and returns the ID and tracking token for the confirmation message.

Leave unknown fields out; triage fills them in. Resolve names to IDs before calling: barangays through `BarangayService.findByName`, incident types by `code`.

## Classifying

Intake gets the classifier through the `MESSAGE_CLASSIFIER` token:

```ts
constructor(
  @Inject(MESSAGE_CLASSIFIER) private readonly classifier: MessageClassifier,
) {}

const classified = await this.classifier.classify(text);
if (!classified) {
  // failed, timed out or unavailable: start the guided form
}
```

`classify` resolves to a `ClassifiedMessage` (`{ intent, newIncident, fields }`), or null when classification fails, times out or is unavailable. `intent` is `{ value, confidence }`, where `value` is `incident`, `question`, `status`, `profile` or `unclear`; only a `question` at or above `ACCEPT_CONFIDENCE` is answered, only a `status` at or above it gets the report's status, and only a `profile` at or above it opens the profile ([Profile](#profile)). `fields` is a `ParsedReport`. `newIncident` is `{ value, confidence }`: whether the message describes another incident than the open report it's given, null when it's given none ([Another report](#another-report)).

`IntakeModule` wires classifiers in two tiers, each enabled by env, and joins them with `firstOf`, which drops a tier with nothing set:

| Tier                                                      | Classifier          | Enabled by                                       |
| --------------------------------------------------------- | ------------------- | ------------------------------------------------ |
| System 1: typed models that answer in under a second      | `ClairicClassifier` | `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` |
| System 2: LLMs, only when every System 1 classifier fails | `GeminiClassifier`  | `GOOGLE_GENERATIVE_AI_API_KEY`                   |

Within a tier and across tiers, `FallbackClassifier` tries each classifier in order and returns the first result. With nothing set, `UnavailableClassifier` always returns null. The next tier runs only on failure, not on low confidence: a field the first classifier isn't sure of is asked, since a resident answers faster than an LLM.

What every classifier reads is defined once, in no vendor's format, by `ExtractionSpecService` (`extraction.ts`). Its `FieldSpec`s ask for `intent` and each report field: enums of the active incident type codes (each listed with its name, plus a description from `INCIDENT_TYPE_HINTS` for a seeded type whose name alone misleads, such as `road_obstruction`) and the severities; `locationText` as text, keeping a barangay the message names; `atHome` as a boolean, true when it happened at the sender's own home; `incidentAt` as a Manila datetime without an offset, counted from the current Manila time its instructions give; `isProxy` as a boolean; and `hurtCount`, how many people are hurt, as an integer. Given an open report, it also asks `newIncident` as a boolean, with the report's type and barangay in its instructions, since Clairic takes no context; they hold only reference data, never the resident's words. New means another type, or the same type in another barangay; without a barangay, only another type. Each field carries its own instructions, which tell every classifier to choose `incident` when a message could be either, so an emergency never waits. The spec also holds context for models that take it, and today's Manila date.

Each classifier translates the spec into its own request and returns answers by field name as `{ value, confidence, p_null? }`, which `toClassified` turns into a `ClassifiedMessage`. A time without an offset is Manila time. A null value takes the model's confidence that the message doesn't say (Clairic's `p_null`), and an invalid value gets 0. `hurtCount` only answers `anyoneHurt` (`yes` above 0, `no` at 0): who is hurt is always asked person by person, since a list of people costs about three quarters of a Clairic call and models miscounted them. `classify(text, { context?, openReport? })` takes optional context for models that read it, which others ignore, and the open report to compare the message to. To add a vendor, write a classifier that translates the spec and add it to its tier.

`ClairicClassifier` (`clairic-classifier.ts`) posts the message to Cloudflare's Clairic on Workers AI over REST (it isn't in the AI SDK), with the spec as Clairic `fields` and `reference_date` set to today. Clairic is a typed extraction model: it answers each field in a forward pass instead of generating text. It takes no context, so each field's instructions stand alone. Calls time out after `CLAIRIC_TIMEOUT_MS` (3s), so the Gemini fallback still fits. `CLAIRIC_MODEL` picks the model (default `@cf/cloudflare/clairic-flash`; `@cf/cloudflare/clairic` is the larger one).

`GeminiClassifier` (`gemini-classifier.ts`) sends the message to Gemini through the AI SDK (`generateText` with `Output.object`). The system prompt is the spec's context, then each field's instructions and choices. Any context `classify` is given (a correction's report) goes in the user prompt before the message, since it quotes the resident. The output schema asks for a value and a confidence per field. Calls time out after `CLASSIFY_TIMEOUT_MS` (10s), counted from when Clairic gives up, so a resident waits up to 13s before the guided form, though a conversation's first message outside the profile is acknowledged after at most `INTENT_DEADLINE_MS`. `GEMINI_MODEL` changes the model (default `gemini-2.5-flash`).

`ChatIntakeService` classifies a conversation's first message before `receiveMessage`, so a `question` at or above `ACCEPT_CONFIDENCE` is answered by the info module and starts no report (`ChatIntakeService.answerQuestion`). It waits for the intent only `INTENT_DEADLINE_MS` (2s), which covers Clairic; a classification still running then is treated as an incident, so the report is created and `receivedReply` sent at once, and its result, when it comes, only fills the fields. Its intent is ignored, since the report is already in the feed: a late `question`, `status` or `profile` gets `receivedReply` and the incident questions, not its answer. A message sent while the profile asks for a name isn't held to the deadline: it's classified in full (up to 13s), since there a timeout would have to mean a profile answer, not an incident ([Profile](#profile)). A `status` intent, asking how a report they sent is going, gets `FeedbackService.statusReply` and starts no report either (`ChatIntakeService.answerStatus`). A greeting or thanks (`SMALL_TALK`, matched before classifying) or an `unclear` intent that names no incident type or place gets the greeting (`greetingReply`, with "New report", "Check status" and "Edit profile") and starts no report. Everything else, including a failed, late or unsure classification, starts a report, so an emergency is never held up by the classifier. The first message is not classified again after `receivedReply`: its `fields` are saved directly. A later message that doesn't fit the question asked, such as a description typed instead of the incident type, is classified then (`ChatIntakeService.saveClassified`). "New report" itself is never classified. Only fields still missing are filled, so a parse never overwrites an answer, except a correction at the review card ([Review card](#review-card)). Fields at or above `ACCEPT_CONFIDENCE` (0.7) are saved through `IntakeService.saveParse`, along with `parsed_automatically = true` and `parse_confidence` for every field:

- `incidentType`: the code resolved to an active type; an unknown code is dropped
- `barangay` / `locationText`: the barangay named in the place through `BarangayService.findIn`, then the place through `geocode`. The barangay isn't a classifier field: residents rarely name it, and listing all 119 was a third of a Clairic call. `findIn` reads `locationText` at any confidence, since the classifier may be unsure only where the place starts and ends, but its barangay counts only if `mentionedIn` finds it in the resident's own message: an LLM can reword a place or make one up. The place itself is saved and geocoded only at `ACCEPT_CONFIDENCE`. It's saved as `location_text` even if it doesn't geocode. Its point, and the barangay it falls in, are saved only when that is the barangay found in the place, or the place names none. When `atHome` is sure and the message names no barangay, the profile's address, barangay and point are saved instead, so "sa balay namon" isn't asked again; the resident sees it on the review card. Only the flag comes from the classifier: the address is never sent to it. A profile with no address leaves the place to the questions.
- `severity` at any time, not only when missing, since it's never asked; it can only raise the report's ([Severity](#severity))
- `anyoneHurt` as given; after a `yes`, chat asks about each person

`isProxy` and `incidentAt` are saved too, but only from a report's first message and only when its parse fills one of the fields above, so a later message can't replace them. When the first message doesn't say whether it's about the sender, chat asks last. Fields below the threshold stay empty, so the questions above ask for them. If parsing fails or fills nothing, nothing is saved: the first message gets the first question, and a later message gets the question again (the guided form).

## Contracts

| Schema                                                                             | Shape                                                                                           |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `parsedReportSchema`                                                               | The classifier's report fields: each as `{ value, confidence }`, 0–1                            |
| `messageIntentSchema`                                                              | `incident`, `question`, `status`, `profile` or `unclear`                                        |
| `parseConfidenceSchema`                                                            | `report.parse_confidence`: field → confidence                                                   |
| `reportInputSchema`                                                                | `createReport` input; needs a resident or a `createdBy` responder                               |
| `dashboardReportInputSchema`                                                       | `POST /intake/reports` body                                                                     |
| `webReportInputSchema`, `webReportCreatedSchema`                                   | `POST /intake/web-reports` body and response                                                    |
| `reportFeedItemSchema`                                                             | A report as the triage feed shows it                                                            |
| `reportDetailSchema`                                                               | One report as a responder reviews it, with the contact number; see triage.md                    |
| `reportCreatedEventSchema`, `reportUpdatedEventSchema`, `reportMessageEventSchema` | Feed item payloads of `report:created`, `report:updated` and `report:message` (`REPORT_EVENTS`) |

Victims have no name field (FR9). A `ParsedReport` carries `anyoneHurt`, never victims; `parse_confidence` may still have `victims` and `barangay` keys on reports parsed before those fields were dropped. `createReport` sets `anyoneHurt` to `yes` when given victims.

Emit feed items encoded (`reportFeedItemSchema.encode(item)`) so dates go out as ISO strings, and decode them on the client. Intake loads them through triage's exported `ReportsService.findFeedItem(id)`; see [triage.md](triage.md).

## Sample data

`pnpm db:seed` adds reports with full intake conversations; see [database.md](database.md#seed-data).
