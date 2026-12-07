"use server";

import { RecurrenceRule } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { updateTaskScheduleSchema } from "@/lib/validation";
import { isWorkspaceSlug, type WorkspaceSlug } from "@/lib/workspace";
import { ensureDefaultWorkspaces } from "@/lib/workspace-server";

function revalidateTaskViews(projectId?: string | null) {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/tasks");
  revalidatePath("/inbox");
  revalidatePath("/notes");
  if (projectId) {
    revalidatePath(`/projects/${projectId}`);
  }
}

function computeNextRecurrenceDate(
  baseDate: Date | null,
  recurrence: RecurrenceRule
): Date {
  const start = baseDate ? new Date(baseDate) : new Date();
  const next = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 9, 0, 0)
  );
  next.setUTCDate(next.getUTCDate() + (recurrence === RecurrenceRule.weekly ? 7 : 1));
  return next;
}

export async function toggleTaskDoneAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  isDone: boolean;
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  if (!isWorkspaceSlug(input.workspaceSlug)) {
    return { ok: false as const, error: "Invalid workspace." };
  }
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[input.workspaceSlug];

    const existing = await prisma.task.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: {
        id: true,
        workspaceId: true,
        projectId: true,
        noteId: true,
        title: true,
        dueDate: true,
        timeBlock: true,
        recurrence: true,
        isDone: true,
      },
    });

    if (!existing) {
      return { ok: false as const, error: "Task not found in active workspace." };
    }

    await prisma.task.update({
      where: { id: existing.id },
      data: { isDone: input.isDone },
    });

    let spawnedTaskId: string | null = null;

    // Auto-spawn the next occurrence when completing a recurring task
    if (
      input.isDone &&
      !existing.isDone &&
      existing.recurrence !== RecurrenceRule.none
    ) {
      const nextDueDate = computeNextRecurrenceDate(
        existing.dueDate,
        existing.recurrence
      );

      const spawned = await prisma.task.create({
        data: {
          workspaceId: existing.workspaceId,
          projectId: existing.projectId,
          noteId: existing.noteId,
          title: existing.title,
          dueDate: nextDueDate,
          timeBlock: existing.timeBlock,
          recurrence: existing.recurrence,
          isDone: false,
        },
        select: { id: true },
      });

      spawnedTaskId = spawned.id;
    }

    revalidateTaskViews(existing.projectId);
    return { ok: true as const, isDone: input.isDone, spawnedTaskId };
  } catch (error) {
    console.error("[Kanso] toggleTaskDoneAction failed:", error);
    return { ok: false as const, error: "Failed to update task." };
  }
}

export async function updateTaskTimeBlockAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  timeBlock: string | null;
}) {
  return updateTaskScheduleAction({
    id: input.id,
    workspaceSlug: input.workspaceSlug,
    timeBlock: input.timeBlock,
  });
}

export async function updateTaskScheduleAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  dueDate?: string | null;
  timeBlock?: string | null;
  recurrence?: "none" | "daily" | "weekly";
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  const parsed = updateTaskScheduleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid schedule input.",
    };
  }
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[parsed.data.workspaceSlug];

    const existing = await prisma.task.findFirst({
      where: { id: parsed.data.id, workspaceId: ws.id },
      select: { id: true, projectId: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Task not found in active workspace." };
    }

    const updateData: {
      dueDate?: Date | null;
      timeBlock?: string | null;
      recurrence?: RecurrenceRule;
    } = {};

    if (parsed.data.dueDate !== undefined) {
      updateData.dueDate = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
    }

    if (parsed.data.timeBlock !== undefined) {
      updateData.timeBlock = parsed.data.timeBlock?.trim() || null;
    }

    if (parsed.data.recurrence !== undefined) {
      updateData.recurrence = parsed.data.recurrence as RecurrenceRule;
    }

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: updateData,
      select: {
        id: true,
        dueDate: true,
        timeBlock: true,
        recurrence: true,
      },
    });

    revalidateTaskViews(existing.projectId);
    return {
      ok: true as const,
      dueDate: updated.dueDate ? updated.dueDate.toISOString() : null,
      timeBlock: updated.timeBlock,
      recurrence: updated.recurrence,
    };
  } catch (error) {
    console.error("[Kanso] updateTaskScheduleAction failed:", error);
    return { ok: false as const, error: "Failed to update task schedule." };
  }
}

export async function deleteTaskAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  if (!isWorkspaceSlug(input.workspaceSlug)) {
    return { ok: false as const, error: "Invalid workspace." };
  }
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[input.workspaceSlug];

    const existing = await prisma.task.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true, projectId: true, isDone: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Task not found in active workspace." };
    }

    await prisma.task.delete({
      where: { id: existing.id },
    });

    revalidateTaskViews(existing.projectId);
    return { ok: true as const, wasOpen: !existing.isDone };
  } catch (error) {
    console.error("[Kanso] deleteTaskAction failed:", error);
    return { ok: false as const, error: "Failed to delete task." };
  }
}
