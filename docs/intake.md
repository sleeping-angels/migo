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

The first message creates a `pending` report unless it is a question about MDRRMO, which the info module answers instead (see [info.md](info.md#chat-answers)). Otherwise it creates the report straight away, so it reaches the feed even if the resident stops replying (US40). Later messages are linked to the same report while it's open: still `pending`, on the same channel, and the resident messaged about it in the last `OPEN_REPORT_MINUTES` (30). After that, the next message starts a new report. A per-resident lock makes a burst of messages open one report.

Pass `newReport: true` to start a report even when one is open. The old report stops taking messages, since only the report holding the resident's latest message is open.

`report:created` is emitted only when `created` is true.

`ChatIntakeService` registers this as a `ChannelsService.onMessage` handler, so every resident message goes through it.

### From the dashboard

`POST /intake/reports` (responders and admins) logs a phone or radio report (FR38). The body is `dashboardReportInputSchema`. The report gets `source_channel` `dashboard`, the signed-in responder as `created_by` and no resident, and the route returns `{ id }`. `GET /intake/incident-types` (public) lists the active incident types for both forms.

The dashboard header's New report button opens the form from any page and, once saved, opens the report in the feed. Its location comes from geo's `LocationPicker` with the barangay select (see [geo.md](geo.md#location-picker)).

### From the report form

`POST /intake/web-reports` is public and files a report from `/report` (FR39), for residents without Messenger. The body is `webReportInputSchema`: the dashboard fields without the incident time, plus a required `contactNumber` (PH mobile, `contactNumberSchema`). The report gets `source_channel` `web` and a new resident holding the number. Residents are never matched by number, so typing someone else's number can't add a report to their profile. A pinned point with no barangay gets the barangay it falls in. The route returns `{ trackingToken }`.

It's rate limited per IP to 5 a minute and 30 an hour (429 over that), loose enough for residents behind one carrier or barangay hall IP. The page uses geo's `LocationPicker` like the dashboard form, and after sending shows the `/status/:token` link, the tracking code and the hotlines.

## Questions

After the first message, the bot asks for the details the report still lacks, one at a time, in `INTAKE_FIELDS` order:

```mermaid
flowchart TD
    A(["Resident message"]) --> NR{"'New report'?"}
    NR -->|Yes| NEW["Start a new report"]
    NR -->|No| O{"Open report?"}
    O -->|Yes| M{"Fields missing?"}
    O -->|No| Q{"A question?"}
    Q -->|Yes| INFO["Answer it (info)"]
    Q -->|No| NEW
    NEW --> ACK["RECEIVED_REPLY"] --> PF["Fill from the classifier"] --> M
    M -->|"Yes, just created"| ASK["Ask first missing field"]
    M -->|"Yes, mid-intake"| ANS{"Message fits<br/>that field?"}
    ANS -->|Yes| SAVE["Save answer"] --> M2{"Any left?"}
    ANS -->|No| P{"Classified, fills<br/>a missing field?"}
    P -->|Yes| M2
    P -->|No| RETRY["retry + same question"]
    M2 -->|Yes| ASK
    M2 -->|No| DONE["DONE_REPLY + 'New report'"]
    M -->|No| FU["FOLLOW_UP_REPLY + 'New report'"]
```

| Field           | Asked as                                | Answer                                                   |
| --------------- | --------------------------------------- | -------------------------------------------------------- |
| `incidentType`  | What happened?                          | Tap or type an active incident type's name or code       |
| `barangay`      | Where is it?                            | A barangay name (`findByName`), else geocoded (below)    |
| `severity`      | How serious is it?                      | Tap or type a level (`parseSeverity`)                    |
| `anyoneHurt`    | Is anyone hurt?                         | Yes, No or Don't know (`parseAnyoneHurt`)                |
| `victims`       | Per person, see below                   | Tap or type each detail, or "Don't know"                 |
| `contactNumber` | What number can responders call you on? | PH mobile (`contactNumberSchema`); saved on the resident |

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

The location answer is matched as a barangay name first (`BarangayService.findByName`), which sets only `barangay_id`. Otherwise it goes to `GeocodingService.geocode`; a place inside a barangay saves the text as `location_text`, the point as `location` and its barangay. Anything else gets the question again. Messenger has no location sharing, so chat takes text only.

Each field's question, retry text, choices and answer parsing live in `QUESTIONS` (`apps/api/src/intake/questions.ts`); add a field there and to `INTAKE_FIELDS`. Apart from the person being asked about, no question state is stored. Each follow-up message answers the first field still missing (`IntakeService.missingFields`), so a field filled any other way is never asked. Missing fields are rechecked after each answer, since one answer can add a question. An answer that doesn't fit gets the question again. After the last answer the bot thanks the resident once, with a "New report" quick reply. Later messages stay on the report as updates (the victim's condition, say), and each gets `FOLLOW_UP_REPLY` with the same quick reply, so no message goes unanswered.

### Another report

Sending "New report" (`NEW_REPORT_CHOICE`, tapped or typed in any case) starts a new report through `receiveMessage({ newReport: true })`, even mid-intake. The bot then asks its questions from the start, skipping the contact number it already has. This lets one sender, such as a barangay official, report several incidents in a row.

Answers go through `IntakeService.answer`, which emits `report:updated`. The contact number is saved on the resident, so their next report skips it.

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

`classify` resolves to a `ClassifiedMessage` (`{ intent, fields }`), or null when classification fails, times out or is unavailable. `intent` is `{ value, confidence }`, where `value` is `incident`, `question` or `unclear`; only a `question` at or above `ACCEPT_CONFIDENCE` is answered. `fields` is a `ParsedReport`.

`IntakeModule` wires classifiers in two tiers, each enabled by env, and joins them with `firstOf`, which drops a tier with nothing set:

| Tier                                                      | Classifier          | Enabled by                                       |
| --------------------------------------------------------- | ------------------- | ------------------------------------------------ |
| System 1: typed models that answer in under a second      | `ClairicClassifier` | `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` |
| System 2: LLMs, only when every System 1 classifier fails | `GeminiClassifier`  | `GOOGLE_GENERATIVE_AI_API_KEY`                   |

Within a tier and across tiers, `FallbackClassifier` tries each classifier in order and returns the first result. With nothing set, `UnavailableClassifier` always returns null. The next tier runs only on failure, not on low confidence: a field the first classifier isn't sure of is asked, since a resident answers faster than an LLM.

What every classifier reads is defined once, in no vendor's format, by `ExtractionSpecService` (`extraction.ts`). Its `FieldSpec`s ask for `intent` and each report field: enums of the active incident type codes and the severities; `locationText` as text, keeping a barangay the message names; `incidentAt` as a datetime; `isProxy` as a boolean; and `hurtCount`, how many people are hurt, as an integer. Each field carries its own instructions, which tell every classifier to choose `incident` when a message could be either, so an emergency never waits. The spec also holds context for models that take it, and today's Manila date.

Each classifier translates the spec into its own request and returns answers by field name as `{ value, confidence, p_null? }`, which `toClassified` turns into a `ClassifiedMessage`. A time without an offset is Manila time. A null value takes the model's confidence that the message doesn't say (Clairic's `p_null`), and an invalid value gets 0. `hurtCount` only answers `anyoneHurt` (`yes` above 0, `no` at 0): who is hurt is always asked person by person, since a list of people costs about three quarters of a Clairic call and models miscounted them. To add a vendor, write a classifier that translates the spec and add it to its tier.

`ClairicClassifier` (`clairic-classifier.ts`) posts the message to Cloudflare's Clairic on Workers AI over REST (it isn't in the AI SDK), with the spec as Clairic `fields` and `reference_date` set to today. Clairic is a typed extraction model: it answers each field in a forward pass instead of generating text. It takes no context, so each field's instructions stand alone. Calls time out after `CLAIRIC_TIMEOUT_MS` (3s), so the Gemini fallback still fits. `CLAIRIC_MODEL` picks the model (default `@cf/cloudflare/clairic-flash`; `@cf/cloudflare/clairic` is the larger one).

`GeminiClassifier` (`gemini-classifier.ts`) sends the message to Gemini through the AI SDK (`generateText` with `Output.object`). The system prompt is the spec's context, then each field's instructions and choices; the output schema asks for a value and a confidence per field. Calls time out after `CLASSIFY_TIMEOUT_MS` (10s). `GEMINI_MODEL` changes the model (default `gemini-2.5-flash`).

`ChatIntakeService` classifies a conversation's first message before `receiveMessage`, so a `question` at or above `ACCEPT_CONFIDENCE` is answered by the info module and starts no report (`ChatIntakeService.answerQuestion`). Everything else, including a failed, unclear or unsure classification, starts a report. The first message is not classified again after `RECEIVED_REPLY`: its `fields` are saved directly. A later message that doesn't fit the question asked, such as a description typed after "New report", is classified then (`ChatIntakeService.fillFromParse`). "New report" itself is never classified. Only fields still missing are filled, so a parse never overwrites an answer. Fields at or above `ACCEPT_CONFIDENCE` (0.7) are saved through `IntakeService.saveParse`, along with `parsed_automatically = true` and `parse_confidence` for every field:

- `incidentType`: the code resolved to an active type; an unknown code is dropped
- `barangay` / `locationText`: the barangay named in the place through `BarangayService.findIn`, then the place through `geocode`. The barangay isn't a classifier field: residents rarely name it, and listing all 119 was a third of a Clairic call. `findIn` only finds names written in the place, so it reads `locationText` at any confidence; the place itself is saved and geocoded only at `ACCEPT_CONFIDENCE`. It's saved as `location_text` even if it doesn't geocode. Its point is saved only when it falls in the named barangay, or no barangay was named.
- `severity` as given
- `anyoneHurt` as given; after a `yes`, chat asks about each person

`isProxy` and `incidentAt` are saved too, but only from a report's first message and only when its parse fills one of the fields above, so a later message can't replace them. Fields below the threshold stay empty, so the questions above ask for them. If parsing fails or fills nothing, nothing is saved: the first message gets the first question, and a later message gets the question again (the guided form).

## Contracts

| Schema                                                 | Shape                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `parsedReportSchema`                                   | The classifier's report fields: each as `{ value, confidence }`, 0–1          |
| `messageIntentSchema`                                  | `incident`, `question` or `unclear`                                           |
| `parseConfidenceSchema`                                | `report.parse_confidence`: field → confidence                                 |
| `reportInputSchema`                                    | `createReport` input; needs a resident or a `createdBy` responder             |
| `dashboardReportInputSchema`                           | `POST /intake/reports` body                                                   |
| `webReportInputSchema`, `webReportCreatedSchema`       | `POST /intake/web-reports` body and response                                  |
| `reportFeedItemSchema`                                 | A report as the triage feed shows it                                          |
| `reportDetailSchema`                                   | One report as a responder reviews it, with the contact number; see triage.md  |
| `reportCreatedEventSchema`, `reportUpdatedEventSchema` | Feed item payloads of `report:created` and `report:updated` (`REPORT_EVENTS`) |

Victims have no name field (FR9). A `ParsedReport` carries `anyoneHurt`, never victims; `parse_confidence` may still have `victims` and `barangay` keys on reports parsed before those fields were dropped. `createReport` sets `anyoneHurt` to `yes` when given victims.

Emit feed items encoded (`reportFeedItemSchema.encode(item)`) so dates go out as ISO strings, and decode them on the client. Intake loads them through triage's exported `ReportsService.findFeedItem(id)`; see [triage.md](triage.md).

## Sample data

`pnpm db:seed` adds reports with full intake conversations; see [database.md](database.md#seed-data).
