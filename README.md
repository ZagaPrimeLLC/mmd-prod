<div align="center">

# MMD Community Care

**Public website + internal operations CRM**

New Jersey DDD approved statewide provider · South Plainfield, NJ

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Tailwind](https://img.shields.io/badge/Tailwind-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Vercel](https://img.shields.io/badge/Vercel-deployed-000000?logo=vercel&logoColor=white)](https://vercel.com)

</div>

---

## Overview

One Next.js application serving two audiences from a single codebase and a single database.

| Surface | Route | Audience |
| :--- | :--- | :--- |
| **Public website** | `/` | Families, guardians, support coordinators |
| **Internal CRM** | `/dashboard` | The MMD operations team |

Keeping them together means one `job_posts` row renders the public Careers listing *and* generates the column on the applicant board. Splitting them would mean two deploys, two schemas, and a synchronisation problem.

---

## Stack

| Layer | Choice |
| :--- | :--- |
| Framework | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind |
| Hosting | Vercel |
| Database | Supabase — dedicated project `zwkpeksrsiaanewuzizc` (Zagaprime org), schema `proj_mmd` |
| Auth | Supabase Auth (magic link, invite-only via Settings), scoped by `hub.is_member('mmd')` |
| Files | Supabase Storage — private bucket `mmd-resumes`, signed URLs only |
| DNS | Cloudflare (planned), Wix panel until the domain transfer completes |

---

## Getting started

```bash
npm install
cp .env.example .env.local    # add the publishable key
npm run dev                   # http://localhost:3000
```

| Script | Does |
| :--- | :--- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint 9 (flat config, `eslint-config-next`) |
| `npm run typecheck` | `tsc --noEmit` |

### Environment

| Variable | Value |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://zwkpeksrsiaanewuzizc.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable key from Supabase → API keys |
| `NEXT_PUBLIC_SUPABASE_SCHEMA` | `proj_mmd` |

Set all three in Vercel → Project → Settings → Environment Variables for Production, Preview and Development.

> [!IMPORTANT]
> Add the deployed URL to **Supabase → Authentication → URL Configuration → Redirect URLs**, including the Vercel preview pattern, or magic-link sign-in will bounce.
>
> Team members are added by an administrator in **Settings → Team and access** (email + role). An existing account joins immediately; anyone else gets an invite that applies their role the first time they sign in at `/login`. To stop uninvited emails creating a login at all, enable **Authentication → Hooks → Before User Created → `proj_mmd.hook_before_user_created`**. Each person sets their name, title and photo on **My profile**.

---

## Database

Schema lives in Supabase project `zwkpeksrsiaanewuzizc`, schema `proj_mmd` (moved off the shared beta.zagram.store host on 2026-09-30). `proj_mmd` must be listed under **Project Settings → Data API → Exposed schemas**. The small `hub` schema holds team membership and is kept so the access rules did not change in the move.

```bash
supabase link --project-ref zwkpeksrsiaanewuzizc
supabase db pull --schema proj_mmd
```

### Tables

**Team** — `cases` · `job_posts` · `applicants` · `applications` · `screenings` · `handoffs` · `tasks` · `comments` · `activity_log`

**Public forms** — `inquiries` · `bookings` · `newsletter_subscribers`

### Access model

> [!NOTE]
> Team tables use **member read + member write** — deliberately *not* `hub.secure_table`, whose default is owner-writes-own-rows. A board where only the creator can move a card is unusable for a shared team.

| Rule | Applies to |
| :--- | :--- |
| Member read + member write | All team tables |
| Delete restricted to `admin` | `applicants`, `applications`, `screenings`, `handoffs` |
| **Append-only** — no update or delete policy for anyone | `activity_log` |
| `anon` **INSERT only**, no select policy | `inquiries`, `bookings`, `newsletter_subscribers` |

The publishable key ships in the client bundle by design. Because no anon select policy exists, that key can submit a form and cannot read a single submission back. Verified against the live REST API:

| Check | Result |
| :--- | :--- |
| Public key inserts an enquiry | `201` |
| Public key reads enquiries | `[]` |
| Public key reads applicants | `[]` |
| Public key updates an enquiry | no rows affected |

---

## The PHI boundary

> [!CAUTION]
> **Employee and applicant PII only. No PHI, ever.**
>
> Supabase's free tier carries **no BAA**. The moment protected health information lands here, it is stored on infrastructure with no agreement covering it.

`cases` holds a code, town, schedule and hours — staffing facts. No individual-served identity, no diagnoses, no care plans, no medication.

**There is no care-notes table and there must not be one.** The absence is the control. Adding one is a compliance decision requiring review, not a feature request.

The real risk is free text. Watch `handoffs.case_info` and `screenings.notes` — that is where PHI enters a system like this, written by someone being helpful about a specific individual. **Review one month after rollout.**

---

## Roles

Held in `hub.memberships`. Roles drive routing and defaults, not access locks.

`admin` · `hr` · `supervisor` · `case_manager` · `coordinator`

---

## Pipeline

```
CareerPlug → New → Screening → Ready → With Coordinator → Appointment Set → Completed
                       ↓
                   Archived (not qualified / unresponsive)
```

CareerPlug stays the system of record for applications. This dashboard is the working surface. Intake is a ladder, built so the source is swappable:

1. **CSV export** — works on any plan, ships first
2. **Notification emails parsed by n8n** — the steady state
3. **Native API / webhooks** — Grow plan only, not currently available

### Jobs

Jobs are created and published in **Dashboard → Jobs**. Publishing sets `status = 'open'` and `published = true`, which is exactly what the anon RLS policy on `job_posts` exposes, so a job appears on `/careers` and at `/careers/<slug>` the moment it is published (the pages are revalidated on every change) and disappears when it is paused or closed. The slug is fixed at creation so shared links survive title edits. Job pages carry `JobPosting` structured data for Google for Jobs.

### Applicant intake

Every way in goes through one database routine, `proj_mmd._ingest_applicant`, which recognises an existing person by CareerPlug ID, then email, then the last ten phone digits, and matches the job by id, CareerPlug job ID, then title.

| Door | Where | Who |
| :--- | :--- | :--- |
| CSV import | Dashboard → Import applicants (`import_applicants`) | admin, ops |
| Automatic feed | `POST /api/intake` with `Authorization: Bearer <key>` (`intake_applicant`) | n8n / Zapier, per key |
| Job page apply form | `/careers/<slug>` (`apply_to_job`) | the public, open jobs only |

Feed keys are created and revoked by an administrator in **Settings → Automatic applicant feed**. Only a SHA-256 of each key is stored; the key is shown once. The route holds no secrets; the database checks the key.

Schema changes live in [supabase/migrations/](supabase/migrations/).

---

## Project layout

```
src/
├── app/
│   ├── (dashboard)/dashboard/   internal CRM, auth-gated
│   ├── auth/callback/           magic-link exchange
│   ├── login/                   team sign-in
│   ├── layout.tsx
│   └── page.tsx                 public home
├── components/
├── lib/
│   ├── supabase/                browser + server clients
│   ├── pipeline.ts              stages, roles, staleness
│   └── site.ts                  site content and service copy
└── proxy.ts                     gates /dashboard (Next 16's name for middleware)
```

---

## Status

**Milestone 1 complete** — schema, RLS, storage, auth, board shell, public home page.

| Next | |
| :--- | :--- |
| Milestone 2 | CSV import · applicant detail |
| Milestone 3 | Screening flow · coordinator handoff |
| Milestone 4 | Task board · PWA · share-target capture |
| Milestone 5 | n8n intake · dashboard · WhatsApp digest |
| Milestone 6 | Adoption review · PHI audit of free-text fields |

## Staff records and CDS access

People holds a record for each member of staff, and CDS access tracks who has a
College of Direct Support login from another agency and whether MMD has
secondary access to it. The rules are in `src/lib/crm/cds.ts` and are repeated in
SQL for the daily check, so change both.

- Never store a CDS UserID (learner ID), a verification code or any part of a Social
  Security number. The first two hold its last four digits. The import drops those
  columns in the browser. Someone types them in when an email to CDS is sent, and they go
  into that email only: no table, log line, error or answer may hold them.
- `run_cds_check()` runs at 12:00 UTC through pg_cron, and after any change to staff or CDS records. It keeps one card on the
  Operations board with counts and no names. The card belongs to Kelvin until someone reassigns it.
- **Email CDS** on the page writes the request or removal, shows the sender, the address and the
  whole text, and sends it. `cds_emails` keeps who sent it, when, to which address and for whom.
  The address starts as `cds_setup.send_to` and can be changed for one email or for good.
- It goes through the same Microsoft 365 set up as the alert emails (see Alert emails, steps 1 to 3).
  CDS answers only an agency's own CDS administrators, so set `MMD_CDS_FROM` in Vercel to that person's
  mailbox and let the app use it too: in step 3 make the filter `Alias -eq 'crmalerts' -or Alias -eq 'THEIRS'`.
  Without it the emails come from `MMD_MAIL_FROM`. `MMD_ALERT_EMAIL_KEY` is not needed for these.
- Until Microsoft is set up, and on every copy that is not the live site, the page offers Copy instead of Send.

Someone added with no job title shows as Job title not set. Anyone with no CDS login
answer shows as Not checked, and is due the same day.

Apply `20261231190000_cds_emails.sql` before deploying the page that sends.

Released with `20261228170000_staff_and_cds_access.sql`, applied before the pages were
deployed. To go back, promote the earlier deployment in Vercel, then run
`supabase/rollback/20261228170000_staff_and_cds_access.sql`.

## Request alerts

A bell in the CRM tells the team when a request, an appointment or a job application comes
in, and each weekday morning when a request has waited more than one business day.

- `team_alerts` holds a kind, a count and which record to open. Never a name or a message.
- Triggers raise the alerts. If one fails, the request is still saved.
- `answered_at` is set the first time someone moves a request off New. Making a card is not a reply.
- `run_request_check()` runs at 13:00 UTC on weekdays through pg_cron.
- The emails are a separate part, under Alert emails.

Apply `20261229210000_request_alerts.sql` before deploying the pages.

## Alert emails

The same alerts by email, sent through MMD's own Microsoft 365 from one mailbox. An email
says what came in and links to the CRM. It has no names, no messages and no record ids.

- An administrator ticks who gets what in **Settings → Team and access**: new requests, or morning reminders. Nobody is ticked to begin with, and nobody is emailed about something they cannot open.
- `alert_emails` is the waiting list. pg_net calls `/api/alert-emails` when something is added, and pg_cron looks again every five minutes. The call carries nothing.
- The route sends only when `VERCEL_ENV` is `production`. It reads the list with `MMD_ALERT_EMAIL_KEY`, which an administrator makes in Settings. The database keeps only its SHA-256.
- Several alerts at once go as one email. One person gets ten an hour at most. One that fails is tried six times.
- There is no Microsoft secret. Vercel signs a short lived token for this project and Microsoft trusts that project alone.
- Wording: `src/lib/crm/alert-mail.ts`. Sending: `src/lib/crm/microsoft-mail.ts`.

Settings in Vercel, production only:

| Name | What it is |
| --- | --- |
| `MMD_MAIL_TENANT_ID` | Directory (tenant) ID of the app in Microsoft Entra |
| `MMD_MAIL_CLIENT_ID` | Application (client) ID of the same app |
| `MMD_MAIL_FROM` | The address that sends, such as a shared mailbox |
| `MMD_ALERT_EMAIL_KEY` | The sending key made in the CRM. Mark it as sensitive |

Set up in Microsoft:

1. In Entra, register an app for this directory only, with no redirect address and no secret. Under **API permissions**, remove what is there and add nothing. A `Mail.Send` permission there would let it send as anyone.
2. In the app, under **Certificates & secrets → Federated credentials**, add one for **Other issuer**. Issuer `https://oidc.vercel.com/TEAM`, subject `owner:TEAM:project:PROJECT:environment:production`, audience `https://vercel.com/TEAM`.
3. In Exchange Online PowerShell, let the app send from that one mailbox:

```powershell
New-Mailbox -Shared -Name "CRM alerts" -Alias crmalerts -PrimarySmtpAddress ADDRESS
New-ServicePrincipal -AppId APP_ID -ObjectId ENTERPRISE_OBJECT_ID -DisplayName "MMD CRM alerts"
New-ManagementScope -Name "CRM alerts mailbox" -RecipientRestrictionFilter "Alias -eq 'crmalerts'"
New-ManagementRoleAssignment -App APP_ID -Role "Application Mail.Send" -CustomResourceScope "CRM alerts mailbox"
Test-ServicePrincipalAuthorization -Identity APP_ID -Resource ADDRESS
```

The object ID is the one on the app's **Enterprise applications** page, not on App registrations.
Microsoft can take up to two hours to apply a change. Renaming the Vercel team or project breaks step 2.

Apply `20261230050000_alert_emails.sql` before deploying the pages.

## Licenses

Expiry dates for CPR and First Aid, driver's license, auto insurance, vehicle registration,
a professional license, and anything else the office names. The rules are in `src/lib/crm/licenses.ts` and are repeated in SQL
for the daily check, so change both.

- Dates only. No license or policy numbers and no copies.
- They are added, edited and removed on the Licenses page, or on the person's own page. One person has one of each kind, so adding it again records the renewal.
- Driving papers count only for people marked as driving for work. Adding one marks them.
- `run_license_check()` runs at 12:10 UTC. Each person's paper is told once at 60, 30 and 7 days, and once when it runs out.

Apply `20261229220000_staff_licenses.sql` after the alerts migration. It copies CPR dates
already on the training list.

## State courses

Deadlines for the courses in Appendix E (November 2026) of the DDD policy manuals. The rules are
in `src/lib/crm/courses.ts` and are repeated in SQL for the daily check, so change both.

- Deadlines are worked out from the start date and never stored.
- A finished course is a row in `trainings` with its `course` key set.
- Direct support staff take them unless their record says otherwise.
- People who started before July 1, 2026 show Not recorded for empty courses and are not chased, except for Failure to Report.
- `run_course_check()` runs at 12:20 UTC. Each course is told at 14 and 3 days, and once when late. Late onboarding packs are told once.
- Not tracked: the yearly professional development hours, and courses for supported employment and supports brokers.

Apply `20261229230000_state_courses.sql` after the licenses migration.

## Training list

MMD's own trainings sit in `training_types`, each in a category. The office adds, moves, renames and
takes them off on the Training page. A record in `trainings` points at the list with `type_id`, so a
category belongs to the training and not to each record. State courses are never on this list.

- A training taken off the list keeps its records and can be put back.
- Removing a record deletes it. The change log keeps who did it, not what it said.

Apply `20261230060000_training_list.sql` after the alert emails migration. It puts the trainings already
recorded on the list under Everything else, to be sorted by hand.

## Follow ups

Applicants can be moved between stages, and each open applicant and request has a follow up date.
The rules are in `src/lib/crm/follow-ups.ts`.

- Noting a call, text or email in `contact_log` sets the next date by itself. There is no column for what was said.
- `run_follow_up_check()` runs at 13:05 UTC on weekdays and puts one count in the bell.
- Nothing is sent. The page opens the phone, text or mail app, and has a message to copy.
- On release, what came in during the last 14 days is due that day. Older open records show No date.

Apply `20261230000000_follow_ups.sql` after the state courses migration.

## Sources

`/dashboard/sources` counts requests and applicants by where they came from, and how far they got. Totals only.
For families the count stops at handed to intake. The names and counts are in `src/lib/crm/sources.ts`.

- `closed_from` keeps the last step before a record was closed. Records closed before the release have none.
- `employees.application_id` links a hire to an application, by the Hired link on the card or by the same email address.
- Page visits are not on this page. They need the visit counts, which are a separate release.

Apply `20261230010000_sources_and_hires.sql` after the follow ups migration.

## Access for one person, and the change log

In Settings, an administrator can switch off website requests, applicants or staff records for one person, on top of their role.
`team_roles.areas_off` holds the list. Restrictive policies enforce it in the database, and the menu follows. An administrator is never shut out.

`activity_log` now has a line for every change a signed in person makes: who, when and which fields. It never keeps the old or new value.

Apply `20261230020000_access_and_log.sql` after the sources migration. It stops if `contacts` turns out to be a view on the live database.

## Answering from the inbox

Answer in the inbox opens a ready reply in the person's own mail or phone. Nothing is sent from the CRM and the words are not kept.
I sent it notes the contact and moves the request to contacted. Sending from the CRM itself waits for an email service.

## Exclusion checks

DDD asks for five lists at hire and every month after. The rules are in `src/lib/crm/exclusions.ts`.
The database adds the day and the person, takes only the current month, and never deletes a check.
`run_exclusion_check()` runs at 13:20 UTC on weekdays: new hires near their start any day, everyone from the 20th.
A member of staff with checks cannot be deleted. Mark them as left instead.

Apply `20261230030000_exclusion_checks.sql` after the access migration.

## Documents and daily reports

`/dashboard/documents` holds MMD's own policies, procedures and blank forms: a file, a link or the steps. Earlier versions are kept.
Files sit in the private `mmd-documents` bucket and open through a link that lasts a minute. Client and staff files do not belong here.

`/dashboard/reports` takes one short report per person per day, for today or yesterday only.

Apply `20261230040000_documents_and_reports.sql` after the exclusion checks migration.

## Hiring steps and the audit pack

A new hire's step moves on by itself once the record is there: CDS access, the courses due before their first day, CPR, then orientation.
Approval and background checks are always moved by a person. The rules are in `src/lib/crm/steps.ts`.
Adding a hire from an application also prepares an onboarding pack. It is a draft until someone sends it.

`/dashboard/audit` lists what is on record and what is missing for each person, for print or as a spreadsheet. Neither needs a migration of its own.

## Website analytics

`/dashboard/analytics` shows visits, sources, places, pages, time and clicks for the
public site, for admin, ops and leadership. The site counts its own visits: the
browser sends small batches to `/api/t`, which cuts them to the list in
`src/lib/analytics/events.ts` and passes them to `record_site_events`.

- Nothing kept can identify a visitor: no cookie, internet address or name, nothing
  typed into a form or picked in the assistant, and no link between a visit and a
  request. Keep it that way. A visit tied to a person asking about care could count as
  health information.
- Nobody can read single visits, not even an administrator. The pages get totals from
  `site_report` and `site_live`, and towns with one or two visits are not named.
- Not counted: signed in team browsers, robots, previews, and browsers that ask not to
  be tracked. Counts are deleted after thirteen months.
- To count a button that is not a link, give it a `data-cta` name. Links count by
  themselves. Tag links in ads and emails with `utm_source` and `utm_campaign`.

To release: update the cookies and tracking section of the privacy policy, apply
`20261229190000_website_analytics.sql`, then deploy. To go back, promote the earlier
deployment, then run the file of the same name in `supabase/rollback`.

The `staging` branch has an older design for the same job (`web_*` tables, and visits
linked to requests). When the two meet, keep this one: its table names are different,
so the older migrations are harmless but no longer needed.
