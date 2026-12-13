import { z } from "zod";
import { HTTPException } from "hono/http-exception";
const text = z.string().trim().min(1).max(200);
export const formField = z.object({
  id: z.string().trim().min(1).max(100),
  label: text,
  type: z.enum([
    "text",
    "textarea",
    "email",
    "number",
    "select",
    "multiselect",
    "date",
    "url",
  ]),
  required: z.boolean(),
  options: z.array(text).max(30).default([]),
  condition: z
    .object({
      fieldId: z.string().min(1).max(100),
      equals: z.string().max(200),
    })
    .optional(),
});
export const formAnswerSchema = z
  .object({
    version: z.number().int(),
    answers: z.record(
      z.string(),
      z.union([z.string().max(4000), z.array(z.string().max(200)).max(30)]),
    ),
  })
  .strict();
export function validateFormAnswers(
  source: string,
  answers: Record<string, string | string[]>,
) {
  const fields = z.array(formField).parse(JSON.parse(source)),
    clean: Record<string, string | string[]> = Object.create(null),
    visible = new Set<string>();
  for (const field of fields) {
    if (
      field.condition &&
      (!visible.has(field.condition.fieldId) ||
        ![clean[field.condition.fieldId]]
          .flat()
          .includes(field.condition.equals))
    )
      continue;
    visible.add(field.id);
    const value = Object.hasOwn(answers, field.id) ? answers[field.id] : "",
      values = Array.isArray(value)
        ? [...new Set(value.map((v) => v.trim()).filter(Boolean))]
        : [value.trim()];
    if (field.required && !values.some((v) => v.trim()))
      throw new HTTPException(400, {
        message: `هذا السؤال مطلوب: ${field.label}`,
      });
    if (field.type !== "multiselect" && Array.isArray(value))
      throw new HTTPException(400, { message: "صيغة الإجابة غير صحيحة." });
    if (
      ["select", "multiselect"].includes(field.type) &&
      values.some((v) => v && !field.options.includes(v))
    )
      throw new HTTPException(400, { message: "أحد الخيارات غير صالح." });
    if (
      values[0] &&
      field.type === "email" &&
      !z.email().safeParse(values[0]).success
    )
      throw new HTTPException(400, { message: "تحقق من البريد الإلكتروني." });
    if (
      values[0] &&
      field.type === "url" &&
      !z.url({ protocol: /^https?$/ }).safeParse(values[0]).success
    )
      throw new HTTPException(400, { message: "أدخل رابط ويب صالحاً." });
    if (
      values[0] &&
      field.type === "number" &&
      !Number.isFinite(Number(values[0]))
    )
      throw new HTTPException(400, { message: "أدخل رقماً صالحاً." });
    if (
      values[0] &&
      field.type === "date" &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(values[0]) ||
        Number.isNaN(Date.parse(values[0])) ||
        new Date(values[0]).toISOString().slice(0, 10) !== values[0])
    )
      throw new HTTPException(400, { message: "أدخل تاريخاً صالحاً." });
    clean[field.id] = field.type === "multiselect" ? values : values[0];
  }
  return { fields, clean };
}
