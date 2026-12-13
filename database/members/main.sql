CREATE TABLE IF NOT EXISTS users (
    membership_number TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    role TEXT NOT NULL DEFAULT 'member',
    point_balance INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER IF NOT EXISTS update_user_updated_at AFTER UPDATE ON users
BEGIN
    UPDATE users SET updated_at = datetime('now') WHERE membership_number = NEW.membership_number;
END;

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS user_info (
    membership_number TEXT PRIMARY KEY REFERENCES users(membership_number) ON DELETE CASCADE ON UPDATE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    en_name TEXT NOT NULL,
    ar_name TEXT NOT NULL,
    phone_number TEXT UNIQUE, -- stored as a string with country code (e.g., "+905316781111")
    sex TEXT CHECK (sex IN ('male', 'female')),
    date_of_birth TEXT, -- stored as ISO 8601 string (e.g., "1990-01-01")
    country TEXT, -- ISO 3166-1 alpha-2 country code (e.g., "US", "TR", etc.)
    region TEXT, -- state/region or province within the country (e.g., "Istanbul", "Aleppo", "California" etc.)
    city TEXT, -- city of residence (e.g., "Fatih", "Al Bab", "Mezitli", "Azaz" etc.)
    address TEXT,
    education_level TEXT, -- highest level of education (e.g., "high_school", "bachelor", "master", "phd", etc.)
    school TEXT, -- name of the school or university
    field_of_study TEXT, -- field of study in the university or major in the high school
    graduation_year INTEGER, -- year of graduation from the high school or university
    blood_type TEXT CHECK (blood_type IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    telegram_id TEXT UNIQUE, -- unique Telegram user ID (e.g., "123456789"), this will be stored by the bot
    telegram_username TEXT,
    social_media_links TEXT, -- JSON string for Dict<string, string> (e.g., {"github": "url", "linkedin": "url", ...})
    profile_picture_url TEXT,
    biography TEXT,
    languages TEXT -- comma-separated list of languages spoken
);

CREATE TRIGGER IF NOT EXISTS update_user_info_updated_at AFTER UPDATE ON user_info
BEGIN
    UPDATE user_info SET updated_at = datetime('now') WHERE membership_number = NEW.membership_number;
END;

CREATE INDEX IF NOT EXISTS idx_user_info_phone_number ON user_info(phone_number);
CREATE INDEX IF NOT EXISTS idx_user_info_telegram_id ON user_info(telegram_id);
CREATE INDEX IF NOT EXISTS idx_user_info_telegram_username ON user_info(telegram_username);

CREATE TABLE IF NOT EXISTS user_registration_info (
    membership_number TEXT PRIMARY KEY REFERENCES users(membership_number) ON DELETE CASCADE ON UPDATE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    where_heard_about_us TEXT, -- how the user heard about the platform (e.g., "friend", "social media", "event", etc.)
    motivation_letter TEXT, -- user's motivation for joining the platform
    friends_on_platform TEXT, -- friends the user knows on the platform (comma-separated list of membership numbers or names),
    interest_in_volunteering TEXT, -- user's interest in volunteering for the platform (e.g., "yes", "no", "maybe")
    previous_experience TEXT -- user's previous experience related to the platform's mission or activities
);

CREATE TRIGGER IF NOT EXISTS update_user_registration_info_updated_at AFTER UPDATE ON user_registration_info
BEGIN
    UPDATE user_registration_info SET updated_at = datetime('now') WHERE membership_number = NEW.membership_number;
END;

CREATE TABLE IF NOT EXISTS user_skills (
    membership_number TEXT NOT NULL REFERENCES users(membership_number) ON DELETE CASCADE ON UPDATE CASCADE,
    skill_id TEXT NOT NULL,
    proficiency_level TEXT CHECK (proficiency_level IN ('beginner', 'intermediate', 'expert')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    type TEXT NOT NULL CHECK (type IN ('skill', 'interest')),
    PRIMARY KEY (membership_number, skill_id, type)
);

CREATE INDEX IF NOT EXISTS idx_user_skills_membership_number ON user_skills(membership_number);
CREATE INDEX IF NOT EXISTS idx_user_skills_skill_id ON user_skills(skill_id);
CREATE INDEX IF NOT EXISTS idx_user_skills_proficiency ON user_skills(proficiency_level);
CREATE INDEX IF NOT EXISTS idx_user_skills_type ON user_skills(type);

CREATE TRIGGER IF NOT EXISTS update_user_skills_updated_at AFTER UPDATE ON user_skills
BEGIN
    UPDATE user_skills SET updated_at = datetime('now') WHERE membership_number = NEW.membership_number AND skill_id = NEW.skill_id;
END;

-- Local account deletion and anonymous historical totals.
CREATE TABLE IF NOT EXISTS account_deletion_jobs (
 membership_number TEXT PRIMARY KEY,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','completed')),
 requested_at TEXT NOT NULL DEFAULT (datetime('now')),
 completed_at TEXT
);
CREATE TRIGGER IF NOT EXISTS prevent_retired_membership_reuse BEFORE INSERT ON users
WHEN EXISTS(SELECT 1 FROM account_deletion_jobs WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'membership_number_retired'); END;

-- Aggregate sequence metadata; no deleted member IDs are retained here.
CREATE TABLE IF NOT EXISTS membership_sequence_watermarks (
 prefix TEXT PRIMARY KEY,
 last_sequence INTEGER NOT NULL CHECK(last_sequence>=0)
);
CREATE TRIGGER IF NOT EXISTS prevent_membership_sequence_reuse BEFORE INSERT ON users
WHEN EXISTS(
 SELECT 1 FROM membership_sequence_watermarks s
 WHERE substr(NEW.membership_number,1,length(s.prefix))=s.prefix
 AND length(NEW.membership_number)>length(s.prefix)
 AND substr(NEW.membership_number,length(s.prefix)+1) NOT GLOB '*[^0-9]*'
 AND CAST(substr(NEW.membership_number,length(s.prefix)+1) AS INTEGER)<=s.last_sequence
)
BEGIN SELECT RAISE(ABORT,'membership_number_retired'); END;
