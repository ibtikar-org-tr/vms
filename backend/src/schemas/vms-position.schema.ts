import { z } from "zod";

const requiredTrimmedString = z.string().trim().min(1);
const optionalTrimmedString = z.string().trim().min(1).optional();

export const positionStatusSchema = z.enum(["open", "filled", "closed"]);
export const positionApplicationStatusSchema = z.enum([
  "pending",
  "accepted",
  "rejected",
]);

export const createPositionSchema = z.object({
  projectId: requiredTrimmedString,
  name: requiredTrimmedString.max(160),
  description: optionalTrimmedString,
  createdBy: requiredTrimmedString,
  seats: z.coerce.number().int().min(1).max(999).optional(),
  dates: z
    .array(
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine(
          (v) =>
            !Number.isNaN(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v,
          "أدخل تاريخاً صالحاً.",
        ),
    )
    .max(90)
    .transform((days) => [...new Set(days)].sort())
    .optional(),
  status: positionStatusSchema.optional(),
});

export const updatePositionSchema = createPositionSchema
  .omit({ dates: true })
  .partial()
  .refine(
    (payload) => Object.keys(payload).length > 0,
    "At least one field is required",
  );

export const positionParamsSchema = z.object({
  id: requiredTrimmedString,
});

export const positionApplicationParamsSchema = z.object({
  id: requiredTrimmedString,
});

export const createPositionApplicationSchema = z.object({
  motivationLetter: optionalTrimmedString,
});

export const reviewPositionApplicationSchema = z
  .object({
    status: z.enum(["accepted", "rejected"]),
    note: z.string().trim().max(1000).default(""),
    adminNote: z.string().trim().max(1000).default(""),
  });

export type CreatePositionInput = z.infer<typeof createPositionSchema>;
export type UpdatePositionInput = z.infer<typeof updatePositionSchema>;
export type CreatePositionApplicationInput = z.infer<
  typeof createPositionApplicationSchema
>;
export type ReviewPositionApplicationInput = z.infer<
  typeof reviewPositionApplicationSchema
>;
