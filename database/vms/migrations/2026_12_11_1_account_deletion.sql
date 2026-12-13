CREATE TABLE IF NOT EXISTS retired_accounts (
 membership_number TEXT PRIMARY KEY,
 completed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS anonymous_volunteer_hours (
 id TEXT PRIMARY KEY,
 contributor_key TEXT NOT NULL,
 project_id TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('shift','task')),
 minutes INTEGER NOT NULL CHECK(minutes>=0),
 credited_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS anonymous_hours_project_date ON anonymous_volunteer_hours(project_id,credited_at);
CREATE TRIGGER IF NOT EXISTS require_ownership_transfer BEFORE INSERT ON retired_accounts
WHEN EXISTS(SELECT 1 FROM projects WHERE owner=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_still_owns_projects'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_projects_insert BEFORE INSERT ON projects
WHEN NEW.owner IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.owner)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_projects_update BEFORE UPDATE OF owner ON projects
WHEN NEW.owner IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.owner)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_project_members_insert BEFORE INSERT ON project_members
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_project_members_update BEFORE UPDATE OF membership_number ON project_members
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_tasks_insert BEFORE INSERT ON tasks
WHEN NEW.assigned_to IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.assigned_to)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_tasks_update BEFORE UPDATE OF assigned_to ON tasks
WHEN NEW.assigned_to IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.assigned_to)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_position_applications_insert BEFORE INSERT ON position_applications
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_position_applications_update BEFORE UPDATE OF membership_number ON position_applications
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_event_registrations_insert BEFORE INSERT ON event_registrations
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_event_registrations_update BEFORE UPDATE OF membership_number ON event_registrations
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_event_admins_insert BEFORE INSERT ON event_admins
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_event_admins_update BEFORE UPDATE OF membership_number ON event_admins
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_club_members_insert BEFORE INSERT ON club_members
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
CREATE TRIGGER IF NOT EXISTS prevent_retired_club_members_update BEFORE UPDATE OF membership_number ON club_members
WHEN NEW.membership_number IS NOT NULL AND EXISTS(SELECT 1 FROM retired_accounts WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'account_deleted'); END;
