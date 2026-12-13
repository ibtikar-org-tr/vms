# Local account deletion

Enabled only by `LOCAL_ACCOUNT_DELETION_ENABLED=true` in the offline Worker configuration. No existing demo account was deleted during implementation; destructive checks use an isolated Worker/database fixture.

## Behavior

- Authenticated self-service only: current password, explicit Arabic confirmation, and MFA/recovery code when enabled. The request accepts no target member ID.
- Any owned project (including archived projects) blocks deletion until ownership is transferred.
- Memberships, applications, event registrations, private submissions, preferences, incoming notifications, profile data, avatar, and auth/session records are removed.
- Active assigned tasks become open/unassigned. Approved completed tasks retain their status but lose the deleted member's assignment. Other members' approval records retain an anonymous reviewer marker.
- Approved shift/task minutes are moved into `anonymous_volunteer_hours` before source records are removed. The ledger contains no member ID, name, contact information, work note, task ID or session data. A random contributor key permits historical contributor counting without a member mapping.
- Public volunteer statistics and historical project shift-hour reports include the anonymous ledger. Deleted accounts are absent from directories and assignment options.
- Technical ID reservations in `account_deletion_jobs` and `retired_accounts` prevent membership reuse and new project ownership/team/task assignments to a deleted ID. They contain no profile/contact data and do not represent a visible account.

## Consistency and recovery

D1 databases cannot share one transaction. A durable deletion job fences the account first; VMS cleanup and archival run in one batch; avatar/session cleanup follows; member deletion and completion run in a final members-database batch. Local operations jobs retry pending work. Repeated cleanup cannot duplicate hours because source records are archived/deleted atomically. The audit remains append-only for active accounts; a narrowly scoped deletion exception permits removing audit records whose actor/entity is a retired account.

## Schema

Apply these only to the independently configured local databases:

- `database/members/migrations/2026_12_11_1_account_deletion.sql`
- `database/vms/migrations/2026_12_11_1_account_deletion.sql`
- `database/vms/migrations/2026_12_11_2_account_deletion_audit.sql` (after operations schema)

The additive tables/guards are included in fresh base schemas. The local bootstrap applies the audit exception after the operations schema. Production remains disabled and would require a separately reviewed migration and deployment.

## Verification

`node scripts/verify-account-deletion.mjs` provisions isolated fixtures and checks ownership transfer, password/MFA requirements, self-only requests, clearing memberships/assignments and sessions, retained anonymous totals, other members' approved hours, membership/assignment guards, and recovery from an injected final-database failure without double counting.

Frontend/backend TypeScript checks and browser checks of confirmation, password errors, and ownership-blocked forms also passed. Browser checks intercept deletion requests rather than deleting working demo accounts.
