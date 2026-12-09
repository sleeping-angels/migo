# Info

Public office info, hotlines and the knowledge base (EP4). The office info
page, hotlines, knowledge-base chat answers, FAQ and the admin content editors
are built. Admins change the office details and knowledge-base entries from the
dashboard without a deploy.

- API: `apps/api/src/info/`
- Web: `apps/web/src/features/info/`

## Pages

- `/`: resident home. Offers reporting on Messenger (`VITE_MESSENGER_URL`) or
  through `/report`, a tracking-code box for `/status/:token`, and links to the
  pages below.
- `/info`: the office name, then four sections, each a card:
  - **Address**: the address and a map with the office pinned at its saved
    location.
  - **Hours**: lines from `formatOfficeHours`: "Open 24/7 for emergencies",
    then days sharing hours grouped ("Mon–Fri, 8:00 AM–5:00 PM"), then the
    note.
  - **Contact**: the phone numbers, each a tap-to-call link, and the Facebook
    page as a link, hidden when none is saved.
  - **Staff**: by role, with a name only where the office publishes one.

  Then a link to the hotlines page. Reads `GET /info/office`; while it loads
  or when the API fails, the page shows the seeded defaults from
  `packages/shared/src/info/office.ts`. The seeded numbers come from the
  municipality's emergency contacts page (miagao.gov.ph), the staff roles from
  the MDRRMO's composition under RA 10121 Section 12, and no Facebook page is
  seeded until MDRRMO confirms one.

- `/info/hotlines`: emergency numbers, each a tap-to-call link: 911, then the
  public agencies from `GET /info/hotlines`. 911 stays on the page even when
  the agency list fails to load.
- `/faq`: knowledge-base answers grouped by language, in an accordion. Shows
  the same active entries chat answers from; an empty base says no answers are
  published yet.
- `/about`: what MIGO is and who runs it, how reporting works from message
  to status page, that it doesn't replace 911, radio or calling the office, a
  short note on data with a link to `/privacy`, and links to report and to the
  hotlines. Static text in `about-page.tsx`, except the office phone, which
  comes from `GET /info/office` like `/info`; linked from the home page and the
  resident footer.
- `/privacy`, `/terms`: privacy policy (the FR41 notice) and terms of use,
  linked from the resident footer. Static text in `privacy-page.tsx` and
  `terms-page.tsx`; bump the "Last updated" date when it changes. Drafted by
  the team; MDRRMO must review it before go-live.

Info owns the content editors. They sit under the admin-only dashboard routes:

- `/dashboard/admin/knowledge`: every knowledge-base entry, retired ones
  included. Admins add an answer, edit its title, answer and language, and
  retire or restore it from the table. Retiring hides it from `/faq` and chat
  at once.
- `/dashboard/admin/office`: the office name, then the same four sections as
  `/info` (Address, Hours, Contact, Staff). The address and its pin are one
  `LocationPicker`, as on the report forms: searching, clicking the map or
  dragging the pin keeps them in sync. Hours are a 24/7 checkbox, an
  opening and closing time per weekday, and an optional note; at least one of
  24/7 or a day is required. Phone numbers (1–4) must be Philippine mobiles or
  landlines with an area code and are saved in one written form
  (`formatPhPhone`: "0966 243 0331", "(033) 337-6249"); the first is the one
  the emergency line and the map name. The Facebook page is optional and must
  be a `facebook.com`, `fb.com` or `m.me` link. Staff (1–20) are rows of a
  role and an optional name that admins add, remove and move up. Saving
  replaces every field; `/info`, the responders' map pin, `/about`'s office
  phone, chat answers and the emergency line that ends chat and feedback
  replies use the new details immediately.

## Chat answers

`ChatIntakeService` classifies a conversation's first message (see
[intake.md](intake.md#classifying)). When its intent is `question` at or above
`ACCEPT_CONFIDENCE`, the service calls `InfoService.answer` and sends that reply
instead of starting a report, with a "New report" quick reply in case the
resident meant to report.

`InfoService.answer` answers from MDRRMO's content, never the model's own
knowledge:

- contact and hotline questions: 911 plus the public agencies from
  `GET /info/hotlines` (911 stays even when the query fails);
- questions that name the office or its staff: the office details from the
  `office_info` row, so an admin's edit shows in chat at once and an older
  entry about the office can't contradict it. When the row can't be read, the
  seeded defaults in `packages/shared/src/info/office.ts` answer;
- everything else: the best active entry from the knowledge base. The entry is
  picked by the words the question and the entry share, weighting the title
  over the body. A title word the question itself uses is enough; otherwise
  the title and body together need two matches, so one loose word can't answer.
  Question scaffolding ("where", "when", "open", ...) and the names every
  entry shares (MIGO, MDRRMO, Miagao) don't count, so only topic words match.
  Synonyms are true equivalents only (English, Tagalog and Hiligaynon, so
  "oras" meets "hours" and "kawani" meets "staff"); the entry's `body` is the
  answer, unchanged. Admins maintain entries on `/dashboard/admin/knowledge`;
- address and hours questions no entry answers, or "you" asked whether you are
  open: the office details. These come after the knowledge base because
  evacuation centers and other places have addresses and hours too; "where"
  and "open" alone never reach them;
- anything else, or an unreadable knowledge base: 911 and a link to `/faq`,
  instead of guessing (FR17).

`/faq` lists every active entry; #58 links the info pages from chat.

## API

`GET /info/office` (public, no session) returns the office details as
`{ name, address, location: { lng, lat }, hours: { alwaysOpen, schedule: [{ day, opens, closes }], note }, phones: string[], facebook: string | null, staff: [{ role, name }] }`,
with `day` as `mon`–`sun` and times as 24-hour `HH:MM`. `PUT /info/office`
(admin) replaces every field, validated by `officeInfoUpdateSchema`, and
records the admin as `updated_by`.

`GET /info/faq` (public, no session) lists every active knowledge-base entry as
`{ id, title, body, language }`, by title, for `/faq`.

`GET /info/knowledge` (admin) lists every entry, retired ones included, with
`isActive` and `updatedAt`. `POST /info/knowledge` adds an active entry;
`PATCH /info/knowledge/:id` edits, retires or restores one. Entries are never
deleted; retiring sets `is_active` to false.

`GET /info/hotlines` (public, no session) lists agencies that are public, active
and have a contact number, by name, as `{ name, contactNumber }`. Admins manage
them on `/dashboard/admin/agencies` (see [admin.md](admin.md)). The seeded
numbers are placeholders until MDRRMO supplies the real ones.
