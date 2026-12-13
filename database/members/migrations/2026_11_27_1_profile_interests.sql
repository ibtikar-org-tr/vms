-- Preserve existing rows, while allowing the same name as a skill and an interest.
CREATE TABLE IF NOT EXISTS user_skills_profile_v2 (
 membership_number TEXT NOT NULL REFERENCES users(membership_number) ON DELETE CASCADE ON UPDATE CASCADE,
 skill_id TEXT NOT NULL,
 proficiency_level TEXT CHECK(proficiency_level IN ('beginner','intermediate','expert')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now')),
 type TEXT NOT NULL CHECK(type IN ('skill','interest')),
 PRIMARY KEY(membership_number,skill_id,type)
);
INSERT OR IGNORE INTO user_skills_profile_v2 SELECT membership_number,skill_id,proficiency_level,created_at,updated_at,type FROM user_skills;
DROP TABLE user_skills;
ALTER TABLE user_skills_profile_v2 RENAME TO user_skills;
CREATE INDEX IF NOT EXISTS idx_user_skills_membership_number ON user_skills(membership_number);
CREATE INDEX IF NOT EXISTS idx_user_skills_skill_id ON user_skills(skill_id);
CREATE INDEX IF NOT EXISTS idx_user_skills_proficiency ON user_skills(proficiency_level);
CREATE INDEX IF NOT EXISTS idx_user_skills_type ON user_skills(type);
