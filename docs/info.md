# Info

Public office info, hotlines and the knowledge base (EP4). The office info
page, hotlines, knowledge-base chat answers and FAQ are built; the
knowledge-base editor is not.

- API: `apps/api/src/info/`
- Web: `apps/web/src/features/info/`

## Pages

- `/`: resident home. Offers reporting on Messenger (`VITE_MESSENGER_URL`) or
  through `/report`, a tracking-code box for `/status/:token`, and links to the
  pages below.
- `/info`: the office's address, hours, phone and Facebook page, a location
  map placeholder, the staff roles, and a link to the hotlines page. Static
  content from `officeInfo` in `packages/shared/src/info/office.ts` until admins
  edit it (#70); staff are listed by role, with no names or public directory
  yet.
- `/info/hotlines`: emergency numbers, each a tap-to-call link: 911, then the
  public agencies from `GET /info/hotlines`. 911 stays on the page even when
  the agency list fails to load.
- `/faq`: knowledge-base answers grouped by language, in an accordion. Shows
  the same active entries chat answers from; an empty base says no answers are
  published yet.
- `/about`: what MIGO is and who runs it, how reporting works from message
  to status page, that it doesn't replace 911, radio or calling the office, a
  short note on data with a link to `/privacy`, and links to report and to the
  hotlines. Static text in `about-page.tsx`; linked from the home page and the
  resident footer.
- `/privacy`, `/terms`: privacy policy (the FR41 notice) and terms of use,
  linked from the resident footer. Static text in `privacy-page.tsx` and
  `terms-page.tsx`; bump the "Last updated" date when it changes. Drafted by
  the team; MDRRMO must review it before go-live.

Info also owns the knowledge-base edit pages when they are built.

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
- everything else: the best active entry from the knowledge base. The entry is
  picked by the words the question and the entry share, weighting the title
  over the body. A title word the question itself uses is enough; otherwise
  the title and body together need two matches, so one loose word can't answer.
  Question scaffolding ("where", "when", "open", ...) and the names every
  entry shares (MIGO, MDRRMO, Miagao) don't count, so only topic words match.
  Synonyms are true equivalents only (English, Tagalog and Hiligaynon, so
  "oras" meets "hours" and "kawani" meets "staff"); the entry's `body` is the
  answer, unchanged. Entries come from the development seed until admins edit
  them (#70);
- location and hours with no matching entry: `officeInfo` in
  `packages/shared/src/info/office.ts`, the same text the seed uses, so a
  database with no entries still answers. A question reaches this fallback only
  when it names the office, its address or hours, or asks "you" whether you are
  open; "where" and "open" alone don't, because they also describe bridges and
  evacuation centers;
- anything else, or an unreadable knowledge base: 911 and a link to `/faq`,
  instead of guessing (FR17).

Staff questions are answered from the seeded "Who are the staff at MDRRMO?" entry.
`/faq` lists every active entry; #58 links the info pages from chat.

## API

`GET /info/faq` (public, no session) lists every active knowledge-base entry as `{ id, title, body, language }`, by title, for `/faq`.

`GET /info/hotlines` (public, no session) lists agencies that are public, active and have a contact number, by name, as `{ name, contactNumber }`. Admins manage them on `/dashboard/admin/agencies` (see [admin.md](admin.md)). The seeded numbers are placeholders until MDRRMO supplies the real ones.
