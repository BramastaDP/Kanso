export type WorkspaceSlug = "work" | "personal";

export const WORKSPACE_COOKIE_NAME = "kanso_workspace";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: WorkspaceSlug;
  themeColor: string;
  inboxCount: number;
  openTaskCount: number;
  projects: ProjectSummary[];
  archivedProjects: ProjectSummary[];
}

export interface ProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  status: "active" | "archived";
  noteCount: number;
  taskCount: number;
}

export interface ShellBootstrapData {
  activeSlug: WorkspaceSlug;
  workspaces: Record<WorkspaceSlug, WorkspaceSummary>;
  dbConnected: boolean;
  authEnabled: boolean;
}

export const DEFAULT_WORKSPACES: Record<
  WorkspaceSlug,
  { id: string; name: string; slug: WorkspaceSlug; themeColor: string }
> = {
  work: {
    id: "ws_work",
    name: "Work",
    slug: "work",
    themeColor: "#3B82F6",
  },
  personal: {
    id: "ws_personal",
    name: "Personal",
    slug: "personal",
    themeColor: "#10B981",
  },
};

export function isWorkspaceSlug(value: string | undefined | null): value is WorkspaceSlug {
  return value === "work" || value === "personal";
}

export function normalizeWorkspaceSlug(value: string | undefined | null): WorkspaceSlug {
  return isWorkspaceSlug(value) ? value : "work";
}
