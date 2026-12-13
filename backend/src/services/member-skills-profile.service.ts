import {
  getSkillById,
  getSkillByName,
} from "../repositories/vms-skills.repository";
import { getUserSkillsByMembershipNumber } from "../repositories/user-skills.repository";
import type { AppBindings } from "../types/bindings";
import { generateId } from "../utils/id";

function uniqueTrimmedValues(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function splitCsv(value: string | null | undefined): string[] {
  if (!value?.trim()) return [];
  return uniqueTrimmedValues(value.split(/[,،\n]/).map((part) => part.trim()));
}

async function getOrCreateSkillId(
  vmsDb: AppBindings["VMS_DB"],
  skillName: string,
): Promise<string> {
  const existing = await getSkillByName(vmsDb, skillName);
  if (existing) return existing.id;

  const skillId = generateId();
  await vmsDb
    .prepare(
      "INSERT OR IGNORE INTO skills (id,name,description,members,events,tasks) VALUES (?,?,NULL,0,0,0)",
    )
    .bind(skillId, skillName)
    .run();
  const created = await getSkillByName(vmsDb, skillName);
  if (!created) throw new Error("تعذّر حفظ الاهتمام الجديد. أعد المحاولة.");
  return created.id;
}

export async function hydrateProfileSkills(
  membersDb: AppBindings["MEMBERS_DB"],
  vmsDb: AppBindings["VMS_DB"],
  membershipNumber: string,
): Promise<{ skills: string | null; interests: string | null }> {
  const rows = await getUserSkillsByMembershipNumber(
    membersDb,
    membershipNumber,
  );
  const skillNames: string[] = [];
  const interestNames: string[] = [];

  for (const row of rows) {
    const skill = await getSkillById(vmsDb, row.skillId);
    const name = skill?.name?.trim();
    if (!name) continue;
    if (row.type === "interest") interestNames.push(name);
    else skillNames.push(name);
  }

  return {
    skills: skillNames.length ? skillNames.join(", ") : null,
    interests: interestNames.length ? interestNames.join(", ") : null,
  };
}

export async function prepareProfileSkillsFromText(
  membersDb: AppBindings["MEMBERS_DB"],
  vmsDb: AppBindings["VMS_DB"],
  membershipNumber: string,
  skillsText: string | null | undefined,
  interestsText: string | null | undefined,
) {
  const statements = [];
  // Resolve custom names before deleting anything. batch() rolls back all profile changes on failure.
  for (const [type, text] of [
    ["skill", skillsText],
    ["interest", interestsText],
  ] as const) {
    if (text === undefined) continue;
    const ids = [];
    for (const name of splitCsv(text))
      ids.push(await getOrCreateSkillId(vmsDb, name));
    statements.push(
      membersDb
        .prepare("DELETE FROM user_skills WHERE membership_number=? AND type=?")
        .bind(membershipNumber, type),
    );
    for (const id of ids)
      statements.push(
        membersDb
          .prepare(
            "INSERT INTO user_skills(membership_number,skill_id,type,proficiency_level) VALUES (?,?,?,?)",
          )
          .bind(
            membershipNumber,
            id,
            type,
            type === "skill" ? "beginner" : null,
          ),
      );
  }
  return statements;
}
