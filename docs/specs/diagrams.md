# MIGO use case and sequence diagrams

Use case and sequence diagrams for MIGO's core features, based on the module docs and user flows. Where the two differ, the module docs win.

Mermaid has no native use case diagram, so these use flowcharts: 👤 marks an actor, rounded nodes are use cases, the box is the system boundary and dotted arrows are «include» or «extend».

| #   | Feature                           | Diagrams   |
| --- | --------------------------------- | ---------- |
| 1   | Incident intake                   | 1A, 1B, 1C |
| 2   | Report status and feedback        | 2A, 2B     |
| 3   | Resident profiles                 | 3A, 3B     |
| 4   | Public information                | 4A, 4B     |
| 5   | Live feed and triage              | 5A, 5B     |
| 6   | Broadcasts                        | 6A, 6B, 6C |
| 7   | Incident map                      | 7A, 7B     |
| 8   | Access control and administration | 8A, 8B, 8C |

## 1. Incident intake

### Figure 1A: Use case, incident intake

```mermaid
flowchart LR
    R(["👤 Resident"])
    RS(["👤 Responder"])
    subgraph SYS["MIGO: Incident intake"]
        U1(["Report through Messenger"])
        U2(["Report through /report form"])
        U3(["Log a phone or radio report"])
        U4(["Answer follow-up questions"])
        U5(["Review, edit or cancel report"])
        U6(["Create pending report"])
    end
    R --- U1
    R --- U2
    RS --- U3
    U1 -.->|"«include»"| U6
    U2 -.->|"«include»"| U6
    U3 -.->|"«include»"| U6
    U4 -.->|"«extend»"| U1
    U1 -.->|"«include»"| U5
```

### Figure 1B: Sequence, report through Messenger

```mermaid
sequenceDiagram
    actor R as Resident
    participant M as Messenger
    participant CH as channels
    participant IN as intake
    participant CL as Clairic / Gemini
    participant FB as feedback
    participant D as Dashboard

    R->>M: Describe the incident
    M->>CH: Webhook event
    CH->>CH: Save Message row
    CH-->>M: 200 OK
    CH->>IN: New message
    opt First contact
        IN-->>R: Privacy notice
    end
    IN->>CL: Classify message
    Note over IN,CL: Waits up to 2 s for the intent. A late result only fills fields.
    IN->>IN: Create pending report
    IN-)D: report:created
    IN-->>R: Report received, with hotline
    CL-->>IN: Fields with confidence, or failure
    IN->>IN: Save fields at or above 0.7
    loop Each missing field
        IN-->>R: Ask the question
        R->>IN: Answer (through Messenger and channels)
        IN->>IN: Save answer
        IN-)D: report:updated
    end
    IN-->>R: Review card (Confirm, Edit, Cancel)
    alt Confirm
        R->>IN: Confirm
        IN->>FB: confirmReport(reportId)
        FB-->>IN: Tracking link and hotline
        IN-->>R: Confirmation
    else Edit
        R->>IN: Pick a field and answer again
        IN-->>R: Updated review card
    else Cancel
        R->>IN: Cancel, then Yes
        IN->>IN: Mark invalid if still pending
        IN-)D: report:updated
    end
```

### Figure 1C: Sequence, report through the web form

```mermaid
sequenceDiagram
    actor R as Resident
    participant W as /report page
    participant IN as intake
    participant RES as residents
    participant D as Dashboard

    R->>W: Fill in the form
    W->>IN: POST /intake/web-reports
    alt Over the rate limit
        IN-->>W: 429
        W-->>R: Wait or call a hotline
    else Accepted
        IN->>RES: createResident(contact number)
        RES-->>IN: residentId
        IN->>IN: Create pending report
        IN-)D: report:created
        IN-->>W: trackingToken
        W-->>R: Status link and hotlines
    end
```

## 2. Report status and feedback

### Figure 2A: Use case, status and feedback

```mermaid
flowchart LR
    R(["👤 Resident"])
    RS(["👤 Responder"])
    subgraph SYS["MIGO: Feedback"]
        U1(["Check status in chat"])
        U2(["Open status page by token"])
        U3(["Change report status"])
        U4(["Notify resident of new status"])
    end
    R --- U1
    R --- U2
    RS --- U3
    U4 -.->|"«extend»"| U3
    U4 --- R
```

### Figure 2B: Sequence, status updates and checks

```mermaid
sequenceDiagram
    actor RS as Responder
    participant T as triage
    participant FB as feedback
    participant M as Messenger
    actor R as Resident
    participant W as Status page

    RS->>T: POST /triage/reports/:id/status
    T->>T: Save status and ReportEdit
    T->>FB: statusChanged(reportId, from)
    FB->>FB: Wait 10 s for a possible undo
    opt Status still differs and inside 24-hour window
        FB->>M: Status, link and hotline
        M->>R: Status message
    end
    alt Asks in chat
        R->>M: Check status
        M->>FB: statusReply(residentId), via channels and intake
        FB-->>R: Latest status, link and hotline
    else Opens the link
        R->>W: Open /status/:token
        W->>FB: GET /feedback/status/:token
        alt Token found
            FB-->>W: Status, type, barangay, timestamps
        else Unknown token
            FB-->>W: 404
        end
        W-->>R: Result
    end
```

## 3. Resident profiles

### Figure 3A: Use case, resident profiles

```mermaid
flowchart LR
    R(["👤 Resident"])
    RS(["👤 Responder"])
    subgraph SYS["MIGO: Residents"]
        U1(["Set up or edit profile in chat"])
        U2(["Browse resident directory"])
        U3(["View profile and report history"])
        U4(["Correct resident details"])
        U5(["Record the change in edit history"])
    end
    R --- U1
    RS --- U2
    RS --- U3
    RS --- U4
    U1 -.->|"«include»"| U5
    U4 -.->|"«include»"| U5
```

### Figure 3B: Sequence, profile updates

```mermaid
sequenceDiagram
    actor R as Resident
    participant IN as intake
    participant P as residents
    participant DB as Database
    participant D as Dashboard
    actor RS as Responder

    R->>IN: Edit profile (through Messenger)
    IN->>P: Start profile chat
    alt First setup
        loop Each unset detail
            P-->>R: Ask (Skip or Done offered)
            R->>P: Answer
            P->>DB: Save detail and ResidentEdit
        end
    else Profile exists
        P-->>R: Profile card
        R->>P: Pick a detail and answer
        P->>DB: Save detail and ResidentEdit
    end
    Note over R,P: Chat replies pass through intake and channels

    RS->>D: Edit profile
    D->>P: PUT /residents/:id
    P->>DB: Save changes and ResidentEdit rows
    P-->>D: Updated profile
```

## 4. Public information

### Figure 4A: Use case, public information

```mermaid
flowchart LR
    R(["👤 Resident"])
    A(["👤 Admin"])
    subgraph SYS["MIGO: Info"]
        U1(["Ask a question in chat"])
        U2(["View office info and hotlines"])
        U3(["Read FAQ"])
        U4(["Manage knowledge entries"])
        U5(["Manage office info"])
    end
    R --- U1
    R --- U2
    R --- U3
    A --- U4
    A --- U5
```

### Figure 4B: Sequence, question in chat

```mermaid
sequenceDiagram
    actor R as Resident
    participant IN as intake
    participant CL as Clairic / Gemini
    participant I as info
    participant DB as Database

    R->>IN: Question (through Messenger)
    IN->>CL: Classify message
    CL-->>IN: Intent is question, at or above 0.7
    IN->>I: answer(text)
    I->>DB: Read office info, agencies, knowledge entries
    DB-->>I: MDRRMO content
    alt Content covers it
        I-->>IN: Answer
    else No match
        I-->>IN: 911 and FAQ link
    end
    IN-->>R: Reply with New report button
```

## 5. Live feed and triage

### Figure 5A: Use case, triage

```mermaid
flowchart LR
    RS(["👤 Responder"])
    subgraph SYS["MIGO: Triage"]
        U1(["Monitor live feed"])
        U2(["Search, filter and sort"])
        U3(["View report details"])
        U4(["Correct fields and victims"])
        U5(["Change status"])
        U6(["Undo status change"])
        U7(["Record edit history"])
    end
    RS --- U1
    RS --- U3
    RS --- U4
    RS --- U5
    U2 -.->|"«extend»"| U1
    U6 -.->|"«extend»"| U5
    U4 -.->|"«include»"| U7
    U5 -.->|"«include»"| U7
```

### Figure 5B: Sequence, validate and correct a report

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Dashboard
    participant T as triage
    participant DB as Database
    participant RT as realtime

    RS->>D: Open incidents
    D->>T: GET /triage/reports/page
    T-->>D: One page of reports
    RS->>D: Select a report
    D->>T: GET /triage/reports/:id
    T-->>D: Details, messages, edits
    opt Fields are wrong
        D->>T: PATCH /triage/reports/:id (with updatedAt)
        alt Report changed or intake still open
            T-->>D: 409
        else Valid
            T->>DB: Save fields and ReportEdit rows
            T->>RT: report:updated
            RT-)D: Refresh
        end
    end
    RS->>D: Validate
    D->>T: POST /triage/reports/:id/status
    alt Move not allowed
        T-->>D: 409
    else Allowed
        T->>DB: Save status and ReportEdit
        T->>RT: report:updated
        RT-)D: Refresh
        T-->>D: Updated report, Undo offered
    end
```

## 6. Broadcasts

### Figure 6A: Use case, broadcasts

```mermaid
flowchart LR
    RS(["👤 Responder"])
    R(["👤 Resident"])
    subgraph SYS["MIGO: Broadcasts"]
        U1(["Send advisory"])
        U2(["Send check-in survey"])
        U3(["Select target and preview reach"])
        U4(["Track delivery"])
        U5(["Answer survey"])
        U6(["Escalate response to report"])
        U7(["Read published advisories"])
    end
    RS --- U1
    RS --- U2
    RS --- U4
    RS --- U6
    R --- U5
    R --- U7
    U1 -.->|"«include»"| U3
    U2 -.->|"«include»"| U3
    U6 -.->|"«extend»"| U5
```

### Figure 6B: Sequence, send an advisory

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Dashboard
    participant B as broadcasts
    participant DB as Database
    participant M as Messenger
    actor R as Resident

    RS->>D: Compose and pick a target
    D->>B: POST /broadcasts/reach
    B-->>D: Reachable, outside window, unreachable
    RS->>D: Send
    D->>B: POST /broadcasts/advisories
    B->>DB: Save broadcast and queued deliveries
    loop Each opted-in resident in target
        alt No Messenger identity or inbound time
            B->>DB: Mark failed
        else Last message older than 24 hours
            B->>DB: Mark outside_window
        else Inside window
            B->>M: Send advisory
            M->>R: Advisory
            B->>DB: Mark sent or failed
        end
    end
    D->>B: GET /broadcasts/:id
    B-->>D: Delivery counts
```

### Figure 6C: Sequence, survey and escalation

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Dashboard
    participant B as broadcasts
    participant DB as Database
    actor R as Resident

    RS->>D: Write question, options, respond-by
    D->>B: POST /broadcasts/surveys
    B->>R: Question with quick replies (through Messenger)
    R->>B: Tap an option (through Messenger)
    alt Before respond-by and first answer
        B->>DB: Save BroadcastResponse
        B-->>R: Acknowledge
    else Survey closed
        B-->>R: Survey is closed
    else Already answered
        B->>B: Ignore
    end
    RS->>D: View results
    D->>B: GET /broadcasts/:id
    B-->>D: Counts, answers, no response list
    opt Response needs help
        D->>B: POST /broadcasts/:id/responses/:responseId/escalate
        B->>DB: Create report and link the response
        B-->>D: New report
    end
```

## 7. Incident map

### Figure 7A: Use case, incident map

```mermaid
flowchart LR
    RS(["👤 Responder"])
    subgraph SYS["MIGO: Map"]
        U1(["View incident pins"])
        U2(["Filter pins"])
        U3(["Show emergency facilities"])
        U4(["Search barangay or place"])
    end
    RS --- U1
    RS --- U3
    RS --- U4
    U2 -.->|"«extend»"| U1
```

### Figure 7B: Sequence, view and search the map

```mermaid
sequenceDiagram
    actor RS as Responder
    participant D as Map page
    participant T as triage
    participant G as geo
    participant N as Nominatim

    RS->>D: Open /dashboard/map
    D->>T: GET /triage/reports
    T-->>D: Reports
    D->>G: GET /geo/barangays
    G-->>D: Barangays
    D-->>RS: Pins and facilities
    RS->>D: Type a search
    alt Barangay name
        D-->>RS: Outline and frame the barangay
    else Street or landmark, then Enter
        D->>G: GET /geo/places?q=
        G->>N: Search if not cached
        alt Nominatim fails
            G-->>D: 503
            D-->>RS: Place search unavailable
        else Success
            G-->>D: Matching places
            D-->>RS: Pin the chosen place
        end
    end
```

## 8. Access control and administration

### Figure 8A: Use case, access and administration

```mermaid
flowchart LR
    RS(["👤 Responder"])
    A(["👤 Admin"])
    I(["👤 Invitee"])
    subgraph SYS["MIGO: Auth and admin"]
        U1(["Sign in"])
        U2(["Manage own settings"])
        U3(["Invite user"])
        U4(["Accept invite"])
        U5(["Manage accounts and roles"])
        U6(["Manage incident types, agencies, barangays"])
    end
    RS --- U1
    RS --- U2
    A --- U1
    A --- U3
    A --- U5
    A --- U6
    I --- U4
```

### Figure 8B: Sequence, sign in

```mermaid
sequenceDiagram
    actor U as Responder or Admin
    participant W as Web app
    participant A as API (Better Auth and guards)

    U->>W: Email and password
    W->>A: Sign in
    alt Wrong credentials or deactivated
        A-->>W: Rejected
    else Valid
        A-->>W: Session cookie
        W->>A: Request a protected route
        alt Role not allowed
            A-->>W: 403
        else Allowed
            A-->>W: Data
        end
    end
```

### Figure 8C: Sequence, invite a user

```mermaid
sequenceDiagram
    actor A as Admin
    participant W as Web app
    participant AD as admin
    participant ML as mail
    actor I as Invitee

    A->>W: Enter email and role
    W->>AD: POST /admin/invites
    alt Email has an account or open invite
        AD-->>W: 409
    else New email
        AD->>ML: Send invite link
        ML-->>AD: sent, disabled or failed
        AD-->>W: Invite link
    end
    I->>W: Open /invite/:token
    W->>AD: GET /invites/:token
    alt Link invalid, expired, revoked or used
        AD-->>W: 404
    else Link works
        AD-->>W: Email and role
        I->>W: Set name and password
        W->>AD: POST /invites/:token/accept
        AD-->>W: 204, account created
    end
```
