import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "../frontend/node_modules/typescript/lib/typescript.js";
const code = ts.transpileModule(
  readFileSync(
    new URL("../backend/src/services/achievements.service.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const { memberAchievements } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const base = { minutes: 0, participations: 0, days: 0, projects: 0, months: 0 };
assert(!memberAchievements(base, 1).badges.some((b) => b.earned));
assert.equal(memberAchievements(base, 1).podium, null);
for (const [minutes, id] of [
  [1200, "hours-20"],
  [3000, "hours-50"],
  [6000, "hours-100"],
  [12000, "hours-200"],
]) {
  assert(
    !memberAchievements({ ...base, minutes: minutes - 1 }, null).badges.find(
      (b) => b.id === id,
    ).earned,
  );
  assert(
    memberAchievements({ ...base, minutes }, null).badges.find(
      (b) => b.id === id,
    ).earned,
  );
}
const five = memberAchievements(
  { ...base, minutes: 300, participations: 1, days: 1, projects: 1, months: 1 },
  1,
);
assert(five.badges.find((b) => b.id === "first").earned);
assert(!five.badges.find((b) => b.id === "five").earned);
assert.equal(five.podium.tier, "gold");
const all = memberAchievements(
  { minutes: 12000, participations: 5, days: 10, projects: 3, months: 3 },
  3,
);
assert(all.badges.every((b) => b.earned));
assert.equal(all.podium.tier, "bronze");
assert.equal(memberAchievements({ ...base, minutes: 1 }, 4).podium, null);
console.log(
  "PASS achievement thresholds, participation/day distinctions, locked progress, and podium eligibility",
);
