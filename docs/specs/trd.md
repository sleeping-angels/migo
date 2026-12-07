# Technical requirements

How MIGO is built to meet the [PRD](prd.md): architecture, integrations, the main interactions, security, the NFR approach, the stack and deployment. The data model is in [data-model.md](data-model.md); module paths and API layers are in [architecture.md](../architecture.md).

## Architecture

A modular monolith in three tiers, which can split into services later:

| Tier         | Runs                                           |
| ------------ | ---------------------------------------------- |
| Presentation | The web app: resident site and dashboard (PWA) |
| Application  | The API: one NestJS module per domain          |
| Data         | PostgreSQL with PostGIS                        |

```mermaid
flowchart LR
    RES(["👤 Resident"])
    RSP(["👤 Responder"])
    MSG["Messenger"]

    subgraph Web["Web app"]
        SITE["Resident site"]
        DASH["Dashboard"]
    end

    subgraph API["API"]
        CH["channels"]
        IN["intake"]
        MOD["feedback, residents, info,<br/>broadcasts, triage, map, admin"]
        RT["realtime"]
        JOBS["jobs"]
    end

    DB[("Postgres + PostGIS")]
    CLA["Clairic (Workers AI)"]
    GEM["Gemini"]
    GEO["Nominatim, map tiles"]

    RES --> MSG
    RES --> SITE
    RSP --> DASH
    MSG <-->|webhook| CH
    CH --> IN
    SITE -->|REST| IN
    SITE -->|REST| MOD
    DASH -->|REST| MOD
    RT -->|Socket.IO| DASH
    API --> DB
    IN --> CLA
    IN --> GEM
    MOD --> GEO
```

### Modules

One module per epic, named the same in the API, web app, shared package, docs and issue labels.

| Module       | Epic | Owns                                                                                        |
| ------------ | ---- | ------------------------------------------------------------------------------------------- |
| `channels`   | EP1  | Messenger and web chat adapters, normalizing messages into Chat SDK's Thread and Message    |
| `intake`     | EP1  | Classifier pipeline, guided questions, public report form, proxy reports, victims, location |
| `feedback`   | EP2  | Confirmations, status replies, `/status/:token`                                             |
| `residents`  | EP3  | Profiles, resident directory, channel identities, opt-in                                    |
| `info`       | EP4  | Knowledge base, hotlines, FAQ grounding                                                     |
| `broadcasts` | EP5  | Advisories, surveys, delivery tracking, escalation                                          |
| `triage`     | EP6  | Live feed, filter and sort, edits with audit trail, referrals                               |
| `map`        | EP7  | Summary charts, map and heatmap (read-only)                                                 |
| `messaging`  | EP8  | Direct responder–resident threads                                                           |
| `compliance` | EP9  | Sheet sync, SitRep generation, form exports                                                 |
| `admin`      | EP10 | Accounts, roles, invites, reference data, KB and help content                               |

Platform modules serve the others:

| Module     | Does                                                     |
| ---------- | -------------------------------------------------------- |
| `auth`     | Better Auth, the global session guard and role guards    |
| `realtime` | Socket.IO gateway; server-to-client pushes only          |
| `geo`      | Barangay lookup, Nominatim geocoding (cached), map tiles |
| `mail`     | Outgoing email over SMTP                                 |
| `jobs`     | pg-boss queues: outbound sends, sheet sync               |

## Integrations

| Integration               | Called by                | Purpose                                                                                |
| ------------------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| Messenger Platform        | `channels`               | Receive resident messages by webhook and send replies                                  |
| Cloudflare Workers AI     | `intake`                 | Clairic: classify and extract report fields in one typed pass, without generating text |
| Gemini API (Flash tier)   | `intake`, `info`         | Classifier fallback when Clairic fails, KB answers                                     |
| Nominatim (OpenStreetMap) | `geo`                    | Geocode location text                                                                  |
| OpenFreeMap / OSM tiles   | web (`map`)              | Map tiles for MapLibre                                                                 |
| Weather provider          | `info`                   | Current conditions and forecasts (Stretch)                                             |
| Google Sheets API         | `compliance`             | Spreadsheet sync (Stretch)                                                             |
| SMTP provider             | `mail`                   | Invite emails (Stretch)                                                                |
| Web Push                  | `broadcasts`, `feedback` | Notify web chat residents (Stretch)                                                    |

## Interactions

### Chat intake

```mermaid
sequenceDiagram
    actor R as Resident
    participant M as Messenger
    participant CH as channels
    participant IN as intake
    participant G as Clairic, then Gemini
    participant RT as realtime
    participant D as Dashboard

    R->>M: Describes the incident
    M->>CH: Webhook event
    CH->>CH: Save the Message row
    CH-->>M: 200 OK
    CH->>IN: New message
    IN->>G: Message text
    opt No open report
        Note over IN,G: Waits up to the intent deadline
        IN->>IN: Create a pending report
        IN->>RT: report:created
        RT-->>D: New feed item
        IN->>M: Got it, with the hotline
    end
    alt Parsed
        G-->>IN: Intent, and each field with a confidence
        IN->>IN: Fill the fields it's sure of
    else Failed or timed out
        IN->>IN: Mark parsed_automatically false
    end
    loop Each field still missing
        IN->>M: Ask the next question
        M->>R: Question with quick replies
        R->>M: Answer
        M->>CH: Webhook event
        CH->>IN: Answer
        IN->>RT: report:updated
    end
    IN->>M: Review card
    M->>R: Confirm, Edit or Cancel
    R->>M: Confirm
    M->>CH: Webhook event
    CH->>IN: Confirmed
    IN->>M: Confirmation, tracking link, hotline
    M->>R: Confirmation
```

- The message is saved before the webhook is acknowledged, and a unique `(channel, external_id)` on Message drops platform retries for good. Chat SDK's own dedup only covers a short window.
- The first message opens a pending report unless it is a question about MDRRMO, which is answered instead (FR16), so an incident reaches the feed even if the resident stops answering (FR40). Later messages fill in the same report.
- A field fills only when the classifier is confident about it; everything else is asked. The resident sees the same conversation either way, with fewer or more questions. Thresholds and the timeout come from the labeled test set.
- The classifier fills only missing fields, never replacing an answer, with one exception: a correction typed at the review card. There it may change a field, because the bot shows the resident every change before they confirm.
- The same call also returns the message's intent (incident, general question, status question, profile change or unclear), which routes it as in [user-flows.md](user-flows.md#start-a-conversation). A new conversation's intent is awaited for a short deadline before its report is created, so a general question at or above the confidence threshold starts no report. A message that can't be classified by then is treated as an incident: its report is created and acknowledged at once, and the same call fills its fields when it returns. An emergency sent as a conversation's first message waits at most the deadline for its acknowledgement, never the classifier's full timeout. The exception is a message sent while the profile asks for free text (a name or address): it's classified in full, since a timeout there can't simply mean an incident.
- For a message on an open report that doesn't fit the current question, or comes after the report is complete, the call also gets a short summary of that report (type and barangay, once it has a type) and returns `newIncident` with a confidence, so a different incident starts a new report without a second call. Its threshold is stricter than for fields, and the message must give a type or place, since only those make an incident new. The resident is told the report was split. Taps and fitting answers are never classified.
- A failed or timed-out classification leaves the report pending, linked to its raw message and marked for review. Nothing is lost.
- Location resolves in order: a barangay match, then a shared location (Messenger pin or browser geolocation), then cached Nominatim.
- The bot asks whether the report is about the sender. A no sets `is_proxy` (Stretch). Victims are recorded without names (FR9).
- The public `/report` form skips the chat adapter and calls the same intake service, so both channels feed one pipeline (NFR6).
- Web chat (Stretch) is a React UI behind a custom Chat SDK adapter, so it takes the Messenger path above unchanged.

### Live feed and corrections

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Dashboard
    participant T as triage
    participant RT as realtime
    actor R as Resident

    RS->>D: Correct a field or change the status
    D->>T: Update the report
    T->>T: Save the change and a ReportEdit row
    T->>RT: report:updated
    RT-->>D: Every open dashboard refreshes the report
    opt Status changed (Stretch)
        T->>R: Status update in chat
    end
```

Clients change data only through REST. Socket.IO carries server pushes, with a target of under 5 s (NFR8).

### Status page

```mermaid
sequenceDiagram
    actor R as Resident
    participant W as Status page
    participant F as feedback

    R->>W: Opens /status/:token
    W->>F: Status for the token
    alt Token matches a report
        F-->>W: Status, incident type, barangay, timestamps
    else Unknown token
        F-->>W: 404
    end
```

The token is random and 128-bit, so it can't be guessed, and the page never shows personal details.

### Broadcasts

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Dashboard
    participant B as broadcasts
    participant J as jobs
    participant M as Messenger
    actor R as Resident

    RS->>D: Compose, pick a target, send
    D->>B: Create the broadcast
    B->>B: Resolve target residents
    B->>B: One queued delivery per resident and channel
    B->>J: Queue the sends
    B-->>D: Accepted
    loop Each delivery
        alt Inside the messaging window
            J->>M: Send
            M->>R: Advisory or survey
            J->>B: sent or failed
        else Outside the window
            J->>B: outside_window
        end
    end
    D->>B: Delivery counts
```

- Broadcasts create a Messenger delivery record for every opted-in resident in the selected target. Map-selected barangays, hazard classifications, and land types narrow this set. Active filters intersect; within the hazard and land-type filters, a barangay may match any selected value. Hazard and land classifications come from the resident's barangay record. Residents without a Messenger identity or inbound-message timestamp are recorded as failed until another delivery channel is implemented. Residents whose last Page message is older than 24 hours are recorded as `outside_window`; otherwise MIGO attempts the send.
- A send is allowed only inside Meta's 24-hour standard window after the resident's last message, tracked by `ResidentChannel.last_inbound_at`. Older deliveries are recorded as `outside_window` without contacting Meta; platform rejections are `failed`.
- Targets are the whole municipality by default, or selected barangays and optional hazard and land-type classifications. The barangay filter, hazard filter, and land-type filter intersect.
- A check-in survey sends its answer options as Messenger quick replies. A tap from a resident with a sent delivery records one `BroadcastResponse` before `respond_by`; repeated and late taps do not create another response.
- Broadcast detail lists residents with a sent delivery and no response, counts answers by option, and lets responders create a pending report from a response. The report retains the resident, source channel, barangay and response timestamp; `BroadcastResponse.escalated_report_id` links the records and prevents another escalation.
- Messaging needs a Facebook Page (the team's MIGO Page) and Meta App Review for messaging permissions.

### Sign-in and roles

```mermaid
sequenceDiagram
    actor RS as Responder
    participant W as Web app
    participant A as API

    RS->>W: Email and password on /login
    W->>A: Sign in through Better Auth
    A-->>W: Session cookie for the parent domain
    W->>A: REST call with the cookie
    A->>A: Global session guard, then role guard
    alt No session
        A-->>W: 401
    else Role not allowed
        A-->>W: 403
    else Allowed
        A-->>W: Data
    end
    W->>A: Socket.IO handshake with the cookie
    A-->>W: Joined the dashboard room
```

- The web app and `api.<domain>` share the session through Better Auth's cross-subdomain cookies. CORS allows credentials from the web origin only.
- Every route needs a session unless marked public. Roles are `admin` and `responder`; an admin can do everything a responder can.

## Security and privacy

- Victim names and ID photos are never stored. ID OCR (Stretch) uses an extracted name only in memory, for verification.
- The status page shows only status, incident type, barangay and timestamps.
- HTTPS comes from Cloudflare Pages and Render. Postgres requires TLS, and its credentials live only in the API's environment.
- Secrets live in GitHub Actions secrets and Render environment variables, never in the repo.
- Every correction is logged in `ReportEdit`, and rows retire through status. Nothing is hard-deleted.
- Report text goes to Cloudflare Workers AI (Clairic) and, as a fallback, Gemini, so both data terms must satisfy NFR3 before go-live. Clairic is listed with zero data retention.
- If object storage is added (Stretch), buckets stay private and files are served through signed URLs.

## Non-functional requirements approach

| NFR               | Approach                                                                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR1 Uptime       | Render restarts the API on failure. UptimeRobot pings `/health` every 10 minutes, which also keeps the free instance awake. An Azure VM is the fallback host.                                                         |
| NFR2 Security     | Session guard on every route, role guards, TLS everywhere. See [Security and privacy](#security-and-privacy).                                                                                                         |
| NFR3 Privacy      | No victim names, a privacy notice with its time recorded (FR41), minimal fields on public pages.                                                                                                                      |
| NFR4 Retention    | No automatic deletion. Nightly `pg_dump` kept as a workflow artifact (90 days at most). Free tiers can't hold 1-year backups; revisit if hosting gets a budget.                                                       |
| NFR5 Brownouts    | The dashboard caches the app shell and the last-loaded feed for read-only offline use, with a "last updated" banner. Every bot message carries the hotline.                                                           |
| NFR6 Redundancy   | Messenger and the public web form feed the same intake service. Either works if the other fails.                                                                                                                      |
| NFR7 Coexistence  | Sheet sync and form exports (Stretch) feed the office's existing records instead of replacing them.                                                                                                                   |
| NFR8 Realtime     | Socket.IO pushes, under 5 s from report to feed.                                                                                                                                                                      |
| NFR9 Old hardware | The map loads lazily. Tested on the office's oldest PC.                                                                                                                                                               |
| NFR10 Load spikes | Webhooks acknowledge at once, a resident's first reply waits at most the intent deadline, and sends queue in pg-boss. Intake calls the classifier in-process, since the deadline races the same call it later awaits. |
| NFR11 Maintenance | One language (TypeScript) end to end, one module per domain, docs in the repo.                                                                                                                                        |
| NFR13 Cloud       | Managed free tiers: Cloudflare Pages, Render, Neon.                                                                                                                                                                   |

## Tech stack

### Repo

| Concern  | Choice                                                                                   |
| -------- | ---------------------------------------------------------------------------------------- |
| Monorepo | pnpm workspaces + Turborepo: `apps/web`, `apps/api`, `packages/shared`. Node 22 or later |
| Config   | `@repo/typescript-config`, `@repo/eslint-config`                                         |
| Shared   | `@repo/shared`: Zod 4 only, ESM, built with `tsc -b`                                     |
| Testing  | Vitest in every package (the API through unplugin-swc)                                   |

`@repo/shared` holds Zod enums (the single source for Drizzle `pgEnum` and validation), codecs, constants, and one folder per module with request and response schemas, Socket.IO payloads and small pure helpers. The Drizzle schema, Better Auth config, classifier prompts and React components stay in their app.

### Frontend

| Concern       | Choice                       |
| ------------- | ---------------------------- |
| Framework     | React + Vite                 |
| Routing       | TanStack Router (file-based) |
| Data fetching | TanStack Query               |
| Forms         | TanStack Form + Zod          |
| Tables        | TanStack Table               |
| UI            | Tailwind CSS + shadcn        |
| Charts        | Recharts                     |
| Maps          | MapLibre GL JS               |
| Realtime      | socket.io-client             |
| Auth          | Better Auth React client     |
| PWA           | vite-plugin-pwa              |

### Backend

| Concern         | Choice                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------- |
| Framework       | NestJS 11, modular monolith                                                               |
| ORM             | Drizzle 0.45.x, a global NestJS provider                                                  |
| Validation      | nestjs-zod with schemas from `@repo/shared`                                               |
| Auth            | Better Auth (admin plugin, Drizzle adapter) via `@thallesp/nestjs-better-auth`            |
| Background jobs | pg-boss                                                                                   |
| Realtime        | Socket.IO through a NestJS gateway                                                        |
| Chat            | Vercel Chat SDK with the Messenger adapter and `@chat-adapter/state-pg`                   |
| Classifier      | Clairic-flash on Workers AI over REST; Gemini Flash through the Vercel AI SDK as fallback |
| PDF             | pdfmake (Stretch)                                                                         |
| Spreadsheets    | googleapis for Google Sheets, exceljs for .xlsx (Stretch)                                 |
| Email           | Nodemailer over SMTP (Stretch)                                                            |
| Push            | Web Push (Stretch)                                                                        |

### Data

- Drizzle owns every table, including Better Auth's, so drizzle-kit is the only migration tool. Better Auth's tables are generated into the Drizzle schema by its CLI.
- PostGIS columns are `geometry` in SRID 4326 through a `customType`, since Drizzle's built-in type drops the SRID. Distances in meters cast to `geography`, and spatial queries use the `sql` template.
- Chat SDK keeps dedup, locks and subscriptions in `chat_state_*` tables on the same database. They're outside the Drizzle schema, hold no records and are safe to wipe. Thread history and LLM context come from the Message table, never from SDK state.
- A `MessageClassifier` interface in `intake` hides the classifier. Clairic, a non-generative extraction model, reads messages first because it answers in under a second, where an LLM can take several; Gemini runs only when it fails, and the guided questions when both do.
- No file storage in committed scope: PDFs and spreadsheets are generated on request.

## Deployment

```mermaid
flowchart LR
    U(["Residents and responders"])
    META["Messenger"]
    CF["Cloudflare Pages<br/>web app, main domain"]
    RN["Render<br/>API at api.domain"]
    NEON[("Neon<br/>Postgres + PostGIS")]
    UR["UptimeRobot"]
    GH["GitHub Actions"]
    AZ["Azure VM<br/>fallback API host"]:::fallback

    U --> CF
    U --> META
    META -->|webhook| RN
    CF -->|"REST, Socket.IO"| RN
    RN -->|TLS| NEON
    UR -->|"health check, 10 min"| RN
    GH -->|"migrate, deploy hook"| RN
    GH -->|"nightly pg_dump"| NEON

    classDef fallback stroke-dasharray: 5 5
```

```mermaid
flowchart LR
    PR(["Pull request"]) --> CI["Lint, typecheck,<br/>Vitest, build"]
    PR --> PV["Cloudflare Pages<br/>preview"]
    CI --> M(["Merge to main"])
    M --> MIG["drizzle-kit migrate"] --> RD["Render deploy hook"]
    M --> CFP["Cloudflare Pages<br/>production"]
```

| Concern    | Approach                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local      | Docker Compose for Postgres/PostGIS, or a Neon branch where Docker can't run                                                                                           |
| Demo       | Free tiers: web on Cloudflare Pages, API on Render, database on Neon                                                                                                   |
| Free tiers | Render sleeps after about 15 idle minutes, hence the UptimeRobot ping (750 free hours cover one service). pg-boss polling keeps Neon awake, so watch its compute hours |
| Fallback   | An Azure for Students VM running the API in Docker, if Render's limits get in the way                                                                                  |
| Domain     | A free 1-year domain from the GitHub Student Developer Pack: the web app at the root, the API, Socket.IO and webhook at `api.<domain>`                                 |
| Rollback   | Redeploy the previous Render release. Migrations stay backward-compatible for one release                                                                              |
| Backups    | Nightly `pg_dump` from a scheduled workflow, stored as a workflow artifact, with a restore drill before code freeze                                                    |
