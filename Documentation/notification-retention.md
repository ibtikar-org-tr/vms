# Notification retention

All accounts share one fixed rule: delete each notification when its creation timestamp is at least 14 complete days old, regardless of role or read status. The cutoff uses absolute UTC timestamps, not calendar week numbers. Recent notifications are retained independently, even when other notifications for that account expire.

`purgeExpiredNotifications` runs first in the existing scheduled operations job. It deletes actual rows, with no trash or archive table, and atomically removes corresponding `ops_deliveries` first to respect foreign keys. Work is bounded to four batches of 500 notifications per invocation; larger backlogs continue on the next invocation. The local runner invokes jobs every minute while running; deployed execution uses the existing Worker schedule. No production deployment or remote database change was performed.

Completed, site-only assembly messages lose their shared content and metadata once they are old enough and no recipient has a notification left. A recent recipient notification keeps the shared content available. Email/Telegram campaign history and shared image objects are separate resources and are not blindly removed by notification cleanup. Existing backups and provider recovery snapshots follow their own policies; cleanup is not a promise to overwrite all historical disk bytes.

Attendance reminders use a minimal operational receipt keyed by shift and membership number to prevent regenerated reminders after their notification expires. It contains no notification title/body and cascades with the shift. Legacy reminder receipts are captured during the cleanup transaction. Attendance, explanations, applications, approved hours and audit history are not deleted.

Migration `2026_11_26_4_notification_retention.sql` adds a retention index and the minimal reminder receipt table. All local bootstrap, migration and integration-test loaders include it. Local migration takes the existing backup before applying the additive schema.

Database deletion releases pages for reuse; the physical database file and hosting storage indicator may not shrink immediately. Automatic page reuse is different from file compaction. No disruptive database rebuild or unsupported managed-database vacuum is run by the application. Reference: https://www.sqlite.org/faq.html#q12

Integration coverage includes mixed roles/read states, notifications exactly 14 days old, 15-day notifications, preserved 10-day/just-under-14-day/future timestamps, more than one cleanup batch, related delivery deletion, shared-content retention until the last recipient expires, permanent content removal, repeated cleanup, reminder non-regeneration, and preserved attendance history.
