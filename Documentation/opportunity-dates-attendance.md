# Opportunity dates and attendance

Implemented locally on 26 November 2026. Production data and services were not used.

## Workflow

- Both opportunity creation screens offer one day, an inclusive calendar range, or separate dates. At most 90 unique days are allowed. Invalid calendar dates are rejected on the server. Dates display day/month/year.
- Creation atomically stores the opportunity and one attendance day per date. Each day ends at midnight in Turkey (UTC+03:00). Existing opportunities without dates continue to work. Dates are currently read-only after creation; this release does not reschedule existing attendance history.
- Accepted applicants appear automatically in each scheduled day's roster, alongside confirmed shift signups, without duplicate members. Scheduling does not reserve a separate shift or award hours automatically.
- After a day ends, background jobs notify that project's owner and project managers only, once per day and recipient. The notification opens the corresponding attendance roster. An unrelated platform administrator receives no broadcast.
- Marking a volunteer absent automatically creates and sends a private absence explanation form. The three-day deadline starts when the form is sent. Repeated clicks preserve the original request and deadline.
- A submitted explanation notifies the administrator who sent the request. Administration reviews the answer. An unanswered request expires after three days and appears as an administrative warning. Recording actual attendance corrects the absence request.
- Managers can add an ended day's volunteer to the private blacklist with a mandatory reason, and remove that manual warning with a mandatory correction reason. Both actions are audited; history is retained. Self-flagging, unauthorized changes, premature flags, duplicate active flags, and blank reasons are rejected.
- When the volunteer applies to another project, its reviewing managers see active warnings, the author's display name, the reason and relevant date. Ordinary applicants and public member profiles do not receive these warnings. A warning never automatically rejects an application.
- An unused generated calendar can be deleted with its opportunity. Accepted participation, attendance, signup, hours, absence and administrative history remain protected from deletion.

## Presentation

Opportunity cards, application requests, actionable notifications, opportunity details and application notification messages use explicit opportunity, person and project labels where relevant. Attendance notification links say that they open the attendance roster.

## Operations and validation

The additive migration is `database/vms/migrations/2026_11_26_2_position_attendance.sql`. Local migration, bootstrap and isolated verification loaders include it. The local migration was applied after an automatic backup of all local databases and assets. Background work runs while the local services are running; after downtime, overdue work is processed on restart. Email and Telegram delivery still require separately configured services; local in-app notifications work without them.

Validation: 28 isolated integration groups passed, including project-scoped end-of-day notifications, automatic rosters, absent-form creation and response routing, cross-project warning privacy, mandatory reasons, correction, and unused-calendar deletion. Backend/frontend type checks and frontend production build passed. The local browser review verified the three scheduling modes, adding separate dates, clear application labels, and mobile layout without horizontal overflow. No live local opportunity, attendance or warning was created for browser testing.
