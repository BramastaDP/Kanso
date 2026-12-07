"use server";

import { revalidatePath } from "next/cache";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { updateNoteSchema } from "@/lib/validation";
import { isWorkspaceSlug, type WorkspaceSlug } from "@/lib/workspace";
import { ensureDefaultWorkspaces } from "@/lib/workspace-server";
import type { LinkedTaskItem, NoteRecord } from "@/lib/note-types";

function serializeNote(note: {
  id: string;
  workspaceId: string;
  projectId: string | null;
  project: { id: string; name: string; color: string } | null;
  title: string;
  contentMd: string;
  isInbox: boolean;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  tasks: {
    id: string;
    title: string;
    isDone: boolean;
    timeBlock: string | null;
    dueDate: Date | null;
  }[];
}): NoteRecord {
  return {
    id: note.id,
    workspaceId: note.workspaceId,
    projectId: note.projectId,
    project: note.project,
    title: note.title,
    contentMd: note.contentMd,
    isInbox: note.isInbox,
    isPinned: note.isPinned,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    tasks: note.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      isDone: task.isDone,
      timeBlock: task.timeBlock,
      dueDate: task.dueDate ? task.dueDate.toISOString() : null,
    })),
  };
}

function revalidateNoteViews(projectId?: string | null) {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/notes");
  revalidatePath("/tasks");
  if (projectId) {
    revalidatePath(`/projects/${projectId}`);
  }
}

export async function createNoteAction(input: {
  workspaceSlug: WorkspaceSlug;
  isInbox?: boolean;
  projectId?: string | null;
  title?: string;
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

    let resolvedProjectId: string | null = null;
    if (input.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: input.projectId, workspaceId: ws.id },
        select: { id: true },
      });
      if (!project) {
        return {
          ok: false as const,
          error: "Selected project does not belong to this workspace.",
        };
      }
      resolvedProjectId = project.id;
    }

    const note = await prisma.note.create({
      data: {
        workspaceId: ws.id,
        projectId: resolvedProjectId,
        title: input.title?.trim() || "Untitled Note",
        contentMd: "",
        isInbox: resolvedProjectId ? false : (input.isInbox ?? true),
        isPinned: false,
      },
      include: {
        project: { select: { id: true, name: true, color: true } },
        tasks: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            isDone: true,
            timeBlock: true,
            dueDate: true,
          },
        },
      },
    });

    revalidateNoteViews(resolvedProjectId);
    return { ok: true as const, note: serializeNote(note) };
  } catch (error) {
    console.error("[Kanso] createNoteAction failed:", error);
    return { ok: false as const, error: "Failed to create note." };
  }
}

export async function updateNoteAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  title: string;
  contentMd: string;
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  const parsed = updateNoteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid note update.",
    };
  }
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[parsed.data.workspaceSlug];

    const existing = await prisma.note.findFirst({
      where: { id: parsed.data.id, workspaceId: ws.id },
      select: { id: true, projectId: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Note not found in active workspace." };
    }

    const updated = await prisma.note.update({
      where: { id: existing.id },
      data: {
        title: parsed.data.title || "Untitled Note",
        contentMd: parsed.data.contentMd,
      },
      select: { id: true, title: true, contentMd: true, updatedAt: true },
    });

    revalidateNoteViews(existing.projectId);
    return {
      ok: true as const,
      id: updated.id,
      title: updated.title,
      contentMd: updated.contentMd,
      updatedAt: updated.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error("[Kanso] updateNoteAction failed:", error);
    return { ok: false as const, error: "Failed to save note." };
  }
}

export async function togglePinNoteAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  isPinned: boolean;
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

    const existing = await prisma.note.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true, projectId: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Note not found in active workspace." };
    }

    await prisma.note.update({
      where: { id: existing.id },
      data: { isPinned: input.isPinned },
    });

    revalidateNoteViews(existing.projectId);
    return { ok: true as const, isPinned: input.isPinned };
  } catch (error) {
    console.error("[Kanso] togglePinNoteAction failed:", error);
    return { ok: false as const, error: "Failed to update pin status." };
  }
}

export async function moveNoteToProjectAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  projectId: string | null;
  returnToInbox?: boolean;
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

    const existing = await prisma.note.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true, projectId: true, isInbox: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Note not found in active workspace." };
    }

    let projectRecord: { id: string; name: string; color: string } | null = null;
    if (input.projectId) {
      projectRecord = await prisma.project.findFirst({
        where: { id: input.projectId, workspaceId: ws.id },
        select: { id: true, name: true, color: true },
      });
      if (!projectRecord) {
        return {
          ok: false as const,
          error: "Project does not belong to the active workspace.",
        };
      }
    }

    const nextIsInbox = Boolean(input.returnToInbox && !projectRecord);

    const updated = await prisma.note.update({
      where: { id: existing.id },
      data: {
        projectId: projectRecord ? projectRecord.id : null,
        isInbox: nextIsInbox,
      },
      include: {
        project: { select: { id: true, name: true, color: true } },
      },
    });

    revalidateNoteViews(existing.projectId);
    if (projectRecord) {
      revalidateNoteViews(projectRecord.id);
    }

    return {
      ok: true as const,
      wasInbox: existing.isInbox,
      isInbox: updated.isInbox,
      project: updated.project,
    };
  } catch (error) {
    console.error("[Kanso] moveNoteToProjectAction failed:", error);
    return { ok: false as const, error: "Failed to move note." };
  }
}

export async function linkNoteToTaskAction(input: {
  noteId: string;
  workspaceSlug: WorkspaceSlug;
  existingTaskId?: string;
  newTaskTitle?: string;
  timeBlock?: string;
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

    const note = await prisma.note.findFirst({
      where: { id: input.noteId, workspaceId: ws.id },
      select: { id: true, projectId: true },
    });

    if (!note) {
      return { ok: false as const, error: "Note not found in active workspace." };
    }

    let linkedTask: LinkedTaskItem;

    if (input.existingTaskId) {
      const existingTask = await prisma.task.findFirst({
        where: { id: input.existingTaskId, workspaceId: ws.id },
        select: { id: true },
      });

      if (!existingTask) {
        return { ok: false as const, error: "Task not found in active workspace." };
      }

      const updated = await prisma.task.update({
        where: { id: existingTask.id },
        data: { noteId: note.id },
        select: {
          id: true,
          title: true,
          isDone: true,
          timeBlock: true,
          dueDate: true,
        },
      });

      linkedTask = {
        id: updated.id,
        title: updated.title,
        isDone: updated.isDone,
        timeBlock: updated.timeBlock,
        dueDate: updated.dueDate ? updated.dueDate.toISOString() : null,
      };
    } else {
      const title = input.newTaskTitle?.trim();
      if (!title) {
        return { ok: false as const, error: "Task title is required." };
      }

      const now = new Date();
      const todayUtc = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 0, 0)
      );

      const created = await prisma.task.create({
        data: {
          workspaceId: ws.id,
          projectId: note.projectId,
          noteId: note.id,
          title,
          dueDate: todayUtc,
          timeBlock: input.timeBlock?.trim() || null,
          isDone: false,
        },
        select: {
          id: true,
          title: true,
          isDone: true,
          timeBlock: true,
          dueDate: true,
        },
      });

      linkedTask = {
        id: created.id,
        title: created.title,
        isDone: created.isDone,
        timeBlock: created.timeBlock,
        dueDate: created.dueDate ? created.dueDate.toISOString() : null,
      };
    }

    revalidateNoteViews(note.projectId);
    return {
      ok: true as const,
      task: linkedTask,
      createdNew: !input.existingTaskId,
    };
  } catch (error) {
    console.error("[Kanso] linkNoteToTaskAction failed:", error);
    return { ok: false as const, error: "Failed to link task." };
  }
}

export async function unlinkTaskFromNoteAction(input: {
  taskId: string;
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
      where: { id: input.taskId, workspaceId: ws.id },
      select: { id: true, projectId: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Task not found in active workspace." };
    }

    await prisma.task.update({
      where: { id: existing.id },
      data: { noteId: null },
    });

    revalidateNoteViews(existing.projectId);
    return { ok: true as const };
  } catch (error) {
    console.error("[Kanso] unlinkTaskFromNoteAction failed:", error);
    return { ok: false as const, error: "Failed to unlink task." };
  }
}

export async function deleteNoteAction(input: {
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

    const existing = await prisma.note.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true, projectId: true, isInbox: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Note not found in active workspace." };
    }

    await prisma.note.delete({
      where: { id: existing.id },
    });

    revalidateNoteViews(existing.projectId);
    return { ok: true as const, wasInbox: existing.isInbox };
  } catch (error) {
    console.error("[Kanso] deleteNoteAction failed:", error);
    return { ok: false as const, error: "Failed to delete note." };
  }
}
