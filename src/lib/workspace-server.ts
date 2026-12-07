import { cache } from "react";
import { cookies } from "next/headers";
import { isAuthEnabled } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_WORKSPACES,
  normalizeWorkspaceSlug,
  WORKSPACE_COOKIE_NAME,
  type ShellBootstrapData,
  type WorkspaceSlug,
  type WorkspaceSummary,
} from "@/lib/workspace";

export const getActiveWorkspaceSlug = cache(async (): Promise<WorkspaceSlug> => {
  const cookieStore = await cookies();
  return normalizeWorkspaceSlug(cookieStore.get(WORKSPACE_COOKIE_NAME)?.value);
});

/**
 * Loads the two canonical workspaces ("work" and "personal") in a single read query.
 * Only falls back to upserting if either workspace has not been seeded yet.
 */
export async function ensureDefaultWorkspaces() {
  const existing = await prisma.workspace.findMany({
    where: { slug: { in: ["work", "personal"] } },
  });

  const existingWork = existing.find((w) => w.slug === "work");
  const existingPersonal = existing.find((w) => w.slug === "personal");

  if (existingWork && existingPersonal) {
    return { work: existingWork, personal: existingPersonal };
  }

  const [work, personal] = await Promise.all([
    existingWork ??
      prisma.workspace.upsert({
        where: { slug: "work" },
        update: {},
        create: DEFAULT_WORKSPACES.work,
      }),
    existingPersonal ??
      prisma.workspace.upsert({
        where: { slug: "personal" },
        update: {},
        create: DEFAULT_WORKSPACES.personal,
      }),
  ]);

  return { work, personal };
}

function buildFallbackShellData(activeSlug: WorkspaceSlug): ShellBootstrapData {
  return {
    activeSlug,
    dbConnected: false,
    authEnabled: isAuthEnabled(),
    workspaces: {
      work: {
        ...DEFAULT_WORKSPACES.work,
        inboxCount: 0,
        openTaskCount: 0,
        projects: [],
        archivedProjects: [],
      },
      personal: {
        ...DEFAULT_WORKSPACES.personal,
        inboxCount: 0,
        openTaskCount: 0,
        projects: [],
        archivedProjects: [],
      },
    },
  };
}

/**
 * Memoized per-request loader (React.cache) for persistent App Shell metadata.
 * Prevents duplicate Supabase round-trips when both layout.tsx and page.tsx call it.
 */
export const getShellBootstrapData = cache(
  async (): Promise<ShellBootstrapData> => {
    const activeSlug = await getActiveWorkspaceSlug();

    if (!process.env.DATABASE_URL) {
      return buildFallbackShellData(activeSlug);
    }

    try {
      const { work, personal } = await ensureDefaultWorkspaces();
      const workspaceIds = [work.id, personal.id];

      // Fetch counts & projects for both workspaces in 3 consolidated parallel queries
      const [inboxGroups, openTaskGroups, allProjects] = await Promise.all([
        prisma.note.groupBy({
          by: ["workspaceId"],
          where: { workspaceId: { in: workspaceIds }, isInbox: true },
          _count: { _all: true },
        }),
        prisma.task.groupBy({
          by: ["workspaceId"],
          where: { workspaceId: { in: workspaceIds }, isDone: false },
          _count: { _all: true },
        }),
        prisma.project.findMany({
          where: { workspaceId: { in: workspaceIds } },
          orderBy: { createdAt: "asc" },
          include: {
            _count: {
              select: {
                notes: true,
                tasks: { where: { isDone: false } },
              },
            },
          },
        }),
      ]);

      const inboxByWs = new Map(
        inboxGroups.map((g) => [g.workspaceId, g._count._all])
      );
      const openTasksByWs = new Map(
        openTaskGroups.map((g) => [g.workspaceId, g._count._all])
      );

      const buildSummary = (ws: typeof work): WorkspaceSummary => {
        const wsProjects = allProjects
          .filter((project) => project.workspaceId === ws.id)
          .map((project) => ({
            id: project.id,
            workspaceId: project.workspaceId,
            name: project.name,
            color: project.color,
            status: project.status,
            noteCount: project._count.notes,
            taskCount: project._count.tasks,
          }));

        return {
          id: ws.id,
          name: ws.name,
          slug: normalizeWorkspaceSlug(ws.slug),
          themeColor: ws.themeColor,
          inboxCount: inboxByWs.get(ws.id) ?? 0,
          openTaskCount: openTasksByWs.get(ws.id) ?? 0,
          projects: wsProjects.filter((p) => p.status === "active"),
          archivedProjects: wsProjects.filter((p) => p.status === "archived"),
        };
      };

      return {
        activeSlug,
        dbConnected: true,
        authEnabled: isAuthEnabled(),
        workspaces: {
          work: buildSummary(work),
          personal: buildSummary(personal),
        },
      };
    } catch (error) {
      console.warn("[Kanso] Database unavailable during shell bootstrap:", error);
      return buildFallbackShellData(activeSlug);
    }
  }
);
