-- Remove obsolete booking notifications and their outbound copies. Historical
-- approved work stays intact; opportunity attendance still uses scheduled dates.
DELETE FROM ops_deliveries WHERE notification_id IN (
 SELECT id FROM ops_notifications WHERE href='/operations/shifts' OR instr(dedupe_key,'shift-reminder:')=1
);
DELETE FROM ops_notifications WHERE href='/operations/shifts' OR instr(dedupe_key,'shift-reminder:')=1;
