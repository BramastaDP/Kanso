"use server";

import { RecurrenceRule } from "@prisma/client";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import {
  createProjectSchema,
  quickCaptureSchema,
} from "@/lib/validation";
import {
  isWorkspaceSlug,
  WORKSPACE_COOKIE_NAME,
  type WorkspaceSlug,
} from "@/lib/workspace";
import { ensureDefaultWorkspaces } from "@/lib/workspace-server";

export async function setActiveWorkspaceAction(slug: WorkspaceSlug) {
  const authError = await requireServerAuth();
  if (authError) {
    return { ok: false as const, error: authError };
  }
  if (!isWorkspaceSlug(slug)) {
    return { ok: false as const, error: "Invalid workspace." };
  }

  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE_NAME, slug, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  revalidatePath("/", "layout");
  return { ok: true as const, slug };
}

export interface QuickCaptureInput {
  type: "note" | "task";
  workspaceSlug: WorkspaceSlug;
  title: string;
  contentMd?: string;
  projectId?: string | null;
  timeBlock?: string | null;
  dueDate?: string | null;
  dueToday?: boolean;
  recurrence?: "none" | "daily" | "weekly";
}

export type QuickCaptureResult =
  | {
      ok: true;
      type: "note" | "task";
      workspaceSlug: WorkspaceSlug;
      id: string;
      title: string;
      filedToProject: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export async function quickCaptureAction(
  input: QuickCaptureInput
): Promise<QuickCaptureResult> {
  const authError = await requireServerAuth();
  if (authError) {
    return { ok: false, error: authError };
  }

  const parsed = quickCaptureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid capture payload.",
    };
  }

  if (!process.env.DATABASE_URL) {
    return {
      ok: false,
      error: "Database not configured. Add DATABASE_URL to .env first.",
    };
  }

  const data = parsed.data;

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const targetWorkspace = workspaces[data.workspaceSlug];

    // Strict workspace isolation for optional smart-parsed projectId
    let resolvedProjectId: string | null = null;
    if (data.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: data.projectId, workspaceId: targetWorkspace.id },
        select: { id: true },
      });
      if (project) {
        resolvedProjectId = project.id;
      }
    }

    if (data.type === "note") {
      const note = await prisma.note.create({
        data: {
          workspaceId: targetWorkspace.id,
          projectId: resolvedProjectId,
          title: data.title,
          contentMd: (data.contentMd ?? "").trim(),
          isInbox: !resolvedProjectId,
          isPinned: false,
        },
        select: { id: true, title: true },
      });

      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/inbox");
      revalidatePath("/notes");
      if (resolvedProjectId) {
        revalidatePath(`/projects/${resolvedProjectId}`);
      }

      return {
        ok: true,
        type: "note",
        workspaceSlug: data.workspaceSlug,
        id: note.id,
        title: note.title,
        filedToProject: Boolean(resolvedProjectId),
      };
    }

    const now = new Date();
    const todayDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 0, 0)
    );

    const resolvedDueDate =
      data.dueDate !== undefined
        ? data.dueDate
          ? new Date(data.dueDate)
          : null
        : data.dueToday === false
        ? null
        : todayDate;

    const recurrenceMap: Record<"none" | "daily" | "weekly", RecurrenceRule> = {
      none: RecurrenceRule.none,
      daily: RecurrenceRule.daily,
      weekly: RecurrenceRule.weekly,
    };

    const task = await prisma.task.create({
      data: {
        workspaceId: targetWorkspace.id,
        projectId: resolvedProjectId,
        noteId: null,
        title: data.title,
        dueDate: resolvedDueDate,
        timeBlock: data.timeBlock?.trim() || null,
        recurrence: recurrenceMap[data.recurrence ?? "none"],
        isDone: false,
      },
      select: { id: true, title: true },
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/tasks");
    if (resolvedProjectId) {
      revalidatePath(`/projects/${resolvedProjectId}`);
    }

    return {
      ok: true,
      type: "task",
      workspaceSlug: data.workspaceSlug,
      id: task.id,
      title: task.title,
      filedToProject: Boolean(resolvedProjectId),
    };
  } catch (error) {
    console.error("[Kanso] Quick capture failed:", error);
    return {
      ok: false,
      error: "Could not save to PostgreSQL. Verify your database is running.",
    };
  }
}

export interface CreateProjectInput {
  workspaceSlug: WorkspaceSlug;
  name: string;
  color?: string;
}

export async function createProjectAction(input: CreateProjectInput) {
  const authError = await requireServerAuth();
  if (authError) {
    return { ok: false as const, error: authError };
  }

  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid project input.",
    };
  }

  if (!process.env.DATABASE_URL) {
    return {
      ok: false as const,
      error: "Database not configured. Add DATABASE_URL to .env first.",
    };
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const targetWorkspace = workspaces[parsed.data.workspaceSlug];
    const defaultColor =
      parsed.data.workspaceSlug === "work" ? "#3B82F6" : "#10B981";

    const project = await prisma.project.create({
      data: {
        workspaceId: targetWorkspace.id,
        name: parsed.data.name,
        color: parsed.data.color || defaultColor,
        status: "active",
      },
    });

    revalidatePath("/", "layout");
    return {
      ok: true as const,
      project: {
        id: project.id,
        workspaceId: project.workspaceId,
        name: project.name,
        color: project.color,
        status: project.status,
        noteCount: 0,
        taskCount: 0,
      },
    };
  } catch (error) {
    console.error("[Kanso] Create project failed:", error);
    return {
      ok: false as const,
      error: "Could not create project in database.",
    };
  }
}
