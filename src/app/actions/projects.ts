"use server";

import { ProjectStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { updateProjectSchema } from "@/lib/validation";
import { isWorkspaceSlug, type WorkspaceSlug } from "@/lib/workspace";
import { ensureDefaultWorkspaces } from "@/lib/workspace-server";

function revalidateProjectViews(projectId?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath("/notes");
  revalidatePath("/tasks");
  if (projectId) {
    revalidatePath(`/projects/${projectId}`);
  }
}

export async function updateProjectAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  name: string;
  color: string;
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  const parsed = updateProjectSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid project data.",
    };
  }
  const { id, workspaceSlug, name, color } = parsed.data;
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[workspaceSlug];

    const existing = await prisma.project.findFirst({
      where: { id, workspaceId: ws.id },
      select: { id: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Project not found in active workspace." };
    }

    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: {
        name,
        color,
      },
      select: { id: true, name: true, color: true, status: true },
    });

    revalidateProjectViews(updated.id);
    return { ok: true as const, project: updated };
  } catch (error) {
    console.error("[Kanso] updateProjectAction failed:", error);
    return { ok: false as const, error: "Failed to update project." };
  }
}

export async function toggleProjectArchiveAction(input: {
  id: string;
  workspaceSlug: WorkspaceSlug;
  status: "active" | "archived";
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

    const existing = await prisma.project.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Project not found in active workspace." };
    }

    const nextStatus =
      input.status === "archived" ? ProjectStatus.archived : ProjectStatus.active;

    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: { status: nextStatus },
      select: { id: true, status: true },
    });

    revalidateProjectViews(updated.id);
    return { ok: true as const, status: updated.status };
  } catch (error) {
    console.error("[Kanso] toggleProjectArchiveAction failed:", error);
    return { ok: false as const, error: "Failed to update project status." };
  }
}

export async function deleteProjectAction(input: {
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

    const existing = await prisma.project.findFirst({
      where: { id: input.id, workspaceId: ws.id },
      select: { id: true },
    });

    if (!existing) {
      return { ok: false as const, error: "Project not found in active workspace." };
    }

    // Notes and Tasks have onDelete: SetNull, so deleting a project safely preserves items
    await prisma.project.delete({
      where: { id: existing.id },
    });

    revalidateProjectViews();
    return { ok: true as const };
  } catch (error) {
    console.error("[Kanso] deleteProjectAction failed:", error);
    return { ok: false as const, error: "Failed to delete project." };
  }
}

export async function createProjectTaskAction(input: {
  projectId: string;
  workspaceSlug: WorkspaceSlug;
  title: string;
  timeBlock?: string;
}) {
  const authError = await requireServerAuth();
  if (authError) return { ok: false as const, error: authError };
  const title = input.title.trim();
  if (!title) {
    return { ok: false as const, error: "Task title is required." };
  }
  if (!isWorkspaceSlug(input.workspaceSlug)) {
    return { ok: false as const, error: "Invalid workspace." };
  }
  if (!process.env.DATABASE_URL) {
    return { ok: false as const, error: "Database not configured." };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[input.workspaceSlug];

    const project = await prisma.project.findFirst({
      where: { id: input.projectId, workspaceId: ws.id },
      select: { id: true },
    });

    if (!project) {
      return { ok: false as const, error: "Project not found in active workspace." };
    }

    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 0, 0)
    );

    const task = await prisma.task.create({
      data: {
        workspaceId: ws.id,
        projectId: project.id,
        noteId: null,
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
      },
    });

    revalidateProjectViews(project.id);
    return { ok: true as const, task };
  } catch (error) {
    console.error("[Kanso] createProjectTaskAction failed:", error);
    return { ok: false as const, error: "Failed to add task to project." };
  }
}
