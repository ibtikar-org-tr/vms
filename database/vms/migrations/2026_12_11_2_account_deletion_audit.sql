-- Audit remains append-only except for records belonging to a retired account.
DROP TRIGGER IF EXISTS ops_audit_no_delete;
CREATE TRIGGER ops_audit_no_delete BEFORE DELETE ON ops_audit
WHEN NOT EXISTS(SELECT 1 FROM retired_accounts r WHERE r.membership_number=OLD.actor OR r.membership_number=OLD.entity_id)
BEGIN SELECT RAISE(ABORT,'audit is append only'); END;
