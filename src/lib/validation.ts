import { z } from "zod";

export const workspaceSlugSchema = z.enum(["work", "personal"]);
export const recurrenceSchema = z.enum(["none", "daily", "weekly"]);
export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a valid 6-digit hex code.");

export const timeBlockSchema = z
  .string()
  .trim()
  .max(40, "Time block is too long.")
  .optional()
  .nullable();

export const quickCaptureSchema = z.object({
  type: z.enum(["note", "task"]),
  workspaceSlug: workspaceSlugSchema,
  title: z.string().trim().min(1, "Title is required.").max(240, "Title is too long."),
  contentMd: z.string().max(100_000, "Note content exceeds limit.").optional(),
  projectId: z.string().min(1).max(100).optional().nullable(),
  timeBlock: timeBlockSchema,
  dueDate: z.string().datetime().optional().nullable(),
  dueToday: z.boolean().optional(),
  recurrence: recurrenceSchema.optional(),
});

export const createProjectSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  name: z.string().trim().min(1, "Project name is required.").max(80, "Project name is too long."),
  color: hexColorSchema.optional(),
});

export const updateProjectSchema = z.object({
  id: z.string().min(1).max(100),
  workspaceSlug: workspaceSlugSchema,
  name: z.string().trim().min(1, "Project name is required.").max(80, "Project name is too long."),
  color: hexColorSchema,
});

export const updateNoteSchema = z.object({
  id: z.string().min(1).max(100),
  workspaceSlug: workspaceSlugSchema,
  title: z.string().trim().max(240, "Title is too long."),
  contentMd: z.string().max(200_000, "Note content exceeds limit."),
});

export const updateTaskScheduleSchema = z.object({
  id: z.string().min(1).max(100),
  workspaceSlug: workspaceSlugSchema,
  dueDate: z.string().datetime().nullable().optional(),
  timeBlock: timeBlockSchema,
  recurrence: recurrenceSchema.optional(),
});

export const loginSchema = z.object({
  passcode: z.string().min(1, "Passcode is required.").max(128),
});
