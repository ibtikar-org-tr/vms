# Account deletion

Account deletion is enabled explicitly by the environment flag below. Review deployments use synthetic data; production requires its own reviewed migration and rollout.

```text
LOCAL_ACCOUNT_DELETION_ENABLED=true
```

## Behavior

- Only the authenticated account can request deletion. Current password, typed confirmation, and an enabled MFA/recovery challenge are required.
- All owned projects must be transferred first. Shared projects and tasks are preserved; the deleted account is removed from assignments and memberships.
- Personal records, applications, identified event ratings, forms, attendance/excuses, restrictions, feedback, profile/avatar, hours, points, preferences, devices and sessions are removed.
- Approved hours are deleted rather than archived. Deleted contributions are excluded from public volunteer statistics and project-hour reports. The deprecated anonymous ledger is neither written nor counted.
- Notifications concerning the deleted applications or current completion/hour requests are removed from reviewer inboxes with their delivery records. Other messages and participants remain unchanged.
- Other members' approved work remains valid, including work previously reviewed by the deleted person. Shared workflow references use a generic system marker without identifying the deleted account.
- Only opportunities whose accepted participant was removed can be reopened. Unrelated opportunities and registrations are preserved.
- Temporary deletion jobs and ID fences are removed when cleanup finishes. No completed per-account reservation remains. One aggregate sequence bound per membership prefix prevents old numbers from being allocated again without retaining individual deleted IDs.

## Recovery

The databases do not share one transaction. A pending job blocks access while cleanup runs. Cleanup can be retried after a database or storage failure, including a failure after the user row is already gone. A pending technical job can exist until recovery finishes; it is removed on success. Empty contact values cannot match and delete another person's signup records.

## Schema update

Existing installations need this additive members-database migration before the updated code:

```text
database/members/migrations/2026_12_13_1_membership_sequence_watermarks.sql
```

The table and guard are included in the current members schema snapshot. Do not replay the historical migration chain over an existing snapshot. The old empty anonymous-hours table can remain for migration compatibility; it no longer contributes to results. Shared free-text content is preserved rather than deleting other people's project resources.

## Verification

```sh
node scripts/verify-account-deletion.mjs
```

The isolated fixture checks ownership/password/MFA, deletion of approved hours, fresh statistics, cleared identity reservations, sequence reuse protection, denied assignment of deleted accounts, unrelated hours/approvals/sessions, event ratings, scoped opportunity reopening, reviewer notifications/outbox cleanup, and recovery after final cleanup failure. No working demo account is deleted by these tests.
