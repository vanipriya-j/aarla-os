# Growth

Growth is Aarla OS’s workspace for market discovery and tracking founder-led sales. It runs on the same Next.js app, Postgres connection and cookie sessions as the rest of Aarla OS.

## Setup

1. Apply `20260919120000_growth.sql` with `npm run db:migrate` locally or through `/setup` on Vercel. Leave **Load demo data** unchecked on any database that contains business records.
2. Keep the existing founder login. Configure distinct `AUTH_GROWTH_1_USERNAME`, `AUTH_GROWTH_1_PASSWORD`, `AUTH_GROWTH_2_USERNAME` and `AUTH_GROWTH_2_PASSWORD` values for the two associates. Optionally configure `AUTH_MENTOR_USERNAME` and `AUTH_MENTOR_PASSWORD`. Each username must be unique across all roles. Treat usernames as stable assignment IDs and reassign existing prospects before renaming or removing an associate.
3. Open **Growth → ICPs** as founder and add the initial ICPs with their qualification criteria. The migration seeds pipeline stages only.
4. In **Growth → Settings**, configure activity types, priorities, sources and assignment. Add a line such as `Email=48` once the follow-up cadence is agreed. Associates can apply a configured rule while logging an activity or enter a due date manually.

Growth requires a configured staff login on production builds. Development can use the existing open local mode. Aarla’s server-side Postgres connection must connect as the schema owner or an equivalent privileged service role. Growth tables have row-level security enabled without browser-facing policies. Read scope and write permissions are enforced using verified sessions in the application.

## Daily workflow

| Screen | Route | Use |
| --- | --- | --- |
| Overview | `/growth` | Review work and outcomes by ICP and owner |
| Today | `/growth/today` | Follow up, review assigned prospects and find replies |
| ICPs | `/growth/icps` | Manage ICPs and review conversion metrics |
| Prospects | `/growth/prospects` | Add, search, filter, assign, import or export records |
| Prospect detail | `/growth/prospects/[id]` | Research, record activity, review history and manage next steps |
| Pipeline | `/growth/pipeline` | Review stages and ageing, and update stages |
| Meetings | `/growth/meetings` | Review scheduled and completed meetings |
| Reports | `/growth/reports` | Review conversion, follow-up completion, value and loss reasons |
| Settings | `/growth/settings` | Configure Growth as founder |

- Associates see prospects assigned to their username. Mentors can review all prospects and history in read-only mode. Existing CRM accounts keep Customer Calls access.
- An active prospect’s next action is its earliest pending follow-up. Closing the last pending action requires a replacement, or first moving the prospect to Won, Lost or Nurture. Terminal transitions and archiving close pending follow-ups with a recorded reason. The archive filter provides access to preserved history.
- Tag activities as **Outreach completed** or **Reply received** to include them in reporting. Opportunity stages and their actual won values are recorded on opportunities. The prospect’s stage tracks the relationship separately.
- CSV import supports up to 500 rows per file. Preview identifies invalid records and collisions by normalized company domain, email and phone, including archived records. Confirmation rechecks the database and reports rows skipped. Use the prospect workspace to add additional contacts at the same company.
- Dates and times are entered in IST. Monetary values use INR. Stage codes and terminal behavior remain stable when a stage is renamed or reordered.
- The local demo reset clears Growth records as well because the existing reset truncates organizations with cascade.

## Phase 2

- **Gmail** — link replies to prospect activities via external thread IDs, with deduplication and account-scoped consent.
- **Calendar** — link confirmed meetings to calendar events and synchronize cancellations and time changes.
- **List building** — add reviewed imports from approved sources, retain source URLs and provenance, and check suppression and duplicates before creating prospects. Keep collection and outreach as independently reviewed steps.
