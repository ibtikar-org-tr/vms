import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "../frontend/node_modules/typescript/lib/typescript.js";
const source = readFileSync(
  new URL("../frontend/src/utils/date-format.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const dates = await import(
  "data:text/javascript;base64," + Buffer.from(js).toString("base64")
);
process.env.TZ = "Europe/Istanbul";
assert.equal(dates.formatDate("2026-11-27"), "27/11/2026");
assert.equal(dates.formatDateTime("2026-11-24 12:10:00"), "24/11/2026 15:10");
assert.equal(
  dates.formatDateEntry("2026-11-27T08:00", true),
  "27/11/2026 08:00",
);
assert.equal(
  dates.parseDateEntry("27/11/2026 08:00", true),
  "2026-11-27T08:00",
);
assert.equal(dates.parseDateEntry("29/02/2028"), "2028-02-29");
for (const bad of ["29/02/2026", "31/04/2026", "24/13/2026", "11/27/2026"])
  assert.equal(dates.parseDateEntry(bad), null, bad);
for (const bad of ["27/11/2026 25:00", "27/11/2026 12:60", "27/11/2026"])
  assert.equal(dates.parseDateEntry(bad, true), null, bad);
assert.equal(dates.toDateInputValue("2026-11-27"), "2026-11-27");
assert.equal(dates.mondayOffset(2026, 5), 0);
assert.equal(dates.mondayOffset(2026, 10), 6);
process.env.TZ = "America/Los_Angeles";
assert.equal(dates.formatDate("2026-11-27"), "27/11/2026");
assert.equal(dates.toDateInputValue("2026-11-27"), "2026-11-27");
console.log(
  "PASS day/month/year display, local timestamps, ISO form values, leap dates, invalid dates, Monday-first calendar and timezone-safe date-only values",
);
