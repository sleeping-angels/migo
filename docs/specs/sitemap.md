# Sitemap

Every route, its purpose and who can open it. Wireframes are in [Figma](https://www.figma.com/design/hW0DADlcpwQ231WD1uCaZX/CMSC128_Final-Project?node-id=4007-38091).

```mermaid
flowchart LR
    subgraph Public["Resident site (no login)"]
        H["/"] --> RP["/report"]
        H --> ADV["/advisories"] --> ADVI["/advisories/:id"]
        H --> ST["/status/:token"]
        H --> IN["/info"] --> HL["/info/hotlines"]
        H --> ABT["/about"]
        H --> FAQ["/faq"]:::stretch
        H --> PV["/privacy"]
        H --> TR["/terms"]
    end

    subgraph Dash["Dashboard (/dashboard)"]
        D["/"] --> I["/incidents"] --> ID["/incidents/:id"]
        D --> RE["/residents"] --> RID["/residents/:id"]
        D --> V["/victims"]:::stretch
        D --> M["/map"]
        D --> B["/broadcasts"] --> BID["/broadcasts/:id"]
        D --> E["/export"]:::stretch
        D --> HP["/help"]:::stretch
        D --> SE["/settings"]
        D --> HE["/health"]
        subgraph Admin["Admin only"]
            AD["/admin"] --> AU["/admin/users"]:::stretch
            AD --> AT["/admin/incident-types"]
            AD --> AA["/admin/agencies"]
            AD --> AB["/admin/barangays"]
            AD --> AK["/admin/knowledge"]
            AD --> AO["/admin/office"]
        end
        D --> AD
    end

    H -.->|"responder login link"| L["/login"]
    INV["/invite/:token"] --> L
    L --> D

    classDef stretch stroke-dasharray: 5 5
```

Dashed routes are Stretch or roadmap.

## Resident site (unauthenticated)

| Route             | Purpose                                                        |
| ----------------- | -------------------------------------------------------------- |
| `/`               | Homepage/entry point, links sites below                        |
| `/about`          | What MIGO is, how reporting works, what it is not              |
| `/report`         | Report an incident through a public form (web chat is Stretch) |
| `/advisories`     | Published advisories, newest first, filterable by barangay     |
| `/advisories/:id` | One published advisory, shareable with its own preview         |
| `/status/:token`  | Public status tracking for a submitted report                  |
| `/info`           | Office info: contact, location, staff                          |
| `/info/hotlines`  | Emergency hotline numbers by agency                            |
| `/faq`            | Knowledge-base grounded Q&A (Stretch)                          |
| `/privacy`        | Privacy policy, the FR41 privacy notice                        |
| `/terms`          | Terms of use                                                   |

## Responder dashboard (authenticated)

Every route but `/login` and `/invite/:token` sits under `/dashboard`.

| Route                   | Purpose                                                                                                | Access           |
| ----------------------- | ------------------------------------------------------------------------------------------------------ | ---------------- |
| `/login`                | Responder authentication                                                                               | -                |
| `/invite/:token`        | Set up an invited account: name and password                                                           | -                |
| `/`                     | Home (summary charts and trends are Stretch)                                                           | all roles        |
| `/incidents`            | Live incident feed, filter/sort. Can open incident in a sheet detail without routing to /incidents/:id | all roles        |
| `/incidents/:id`        | Review, correct, referral log, messaging panel                                                         | responder, admin |
| `/residents`            | Resident directory                                                                                     | responder, admin |
| `/residents/:id`        | Resident profile, report and response history, edit details                                            | responder, admin |
| `/victims`              | Cross-incident victim roster (sex, age, condition), linked to source incidents (Roadmap)               | responder, admin |
| `/map`                  | Pin map of incidents and emergency facilities, with place search (heatmap is Stretch)                  | all roles        |
| `/broadcasts`           | Compose an advisory or check-in survey and list past broadcasts                                        | responder, admin |
| `/broadcasts/:id`       | Delivery counts, survey results and non-responses, with response escalation to an incident report      | responder, admin |
| `/export`               | Spreadsheet sync, situational reports, DROMIC exports (Stretch)                                        | responder, admin |
| `/admin`                | Admin landing, links to user management (Stretch)                                                      | admin only       |
| `/admin/users`          | Manage responder accounts and roles, and invite new ones (Stretch)                                     | admin only       |
| `/admin/incident-types` | Add, rename and retire incident types                                                                  | admin only       |
| `/admin/agencies`       | Partner agencies and their hotline numbers                                                             | admin only       |
| `/admin/barangays`      | Barangay coastal and upland flags and hazards, used for advisory targeting                             | admin only       |
| `/admin/knowledge`      | Add, edit and retire knowledge-base answers for `/faq` and chat                                        | admin only       |
| `/admin/office`         | Edit the office details `/info` and chat answers show                                                  | admin only       |
| `/help`                 | In-app help and documentation (Stretch)                                                                | all roles        |
| `/settings`             | Your own account: name, password, theme and sounds                                                     | all roles        |
| `/health`               | System status: API and database health                                                                 | all roles        |
