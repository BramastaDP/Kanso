"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Archive,
  Briefcase,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  FolderKanban,
  Inbox,
  Keyboard,
  Lock,
  Plus,
  Search,
  User,
  X,
} from "lucide-react";
import { createProjectAction } from "@/app/actions/workspace";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { WorkspaceSlug } from "@/lib/workspace";

const NAV_ITEMS = [
  { href: "/inbox", label: "Inbox", icon: Inbox, badgeKey: "inbox" as const },
  { href: "/", label: "Today", icon: CalendarDays, badgeKey: null },
  { href: "/notes", label: "All Notes", icon: FileText, badgeKey: null },
  { href: "/tasks", label: "Tasks", icon: CheckSquare, badgeKey: "tasks" as const },
];

const WORKSPACE_TABS: {
  slug: WorkspaceSlug;
  label: string;
  shortcut: string;
  color: string;
  icon: typeof Briefcase;
}[] = [
  {
    slug: "work",
    label: "Work",
    shortcut: "⌥1",
    color: "#3B82F6",
    icon: Briefcase,
  },
  {
    slug: "personal",
    label: "Personal",
    shortcut: "⌥2",
    color: "#10B981",
    icon: User,
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeSlug,
    activeWorkspace,
    dbConnected,
    authEnabled,
    isMobileSidebarOpen,
    switchWorkspace,
    setMobileSidebarOpen,
    setCommandOpen,
    setShortcutsOpen,
    appendProject,
  } = useWorkspace();

  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [projectError, setProjectError] = useState<string | null>(null);
  const [isCreatingProject, startCreateProject] = useTransition();

  function handleCreateProject(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) return;

    setProjectError(null);
    startCreateProject(async () => {
      const result = await createProjectAction({
        workspaceSlug: activeSlug,
        name: trimmed,
      });

      if (!result.ok) {
        setProjectError(result.error);
        return;
      }

      appendProject(activeSlug, result.project);
      setNewProjectName("");
      setIsAddingProject(false);
      router.refresh();
    });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface border-r border-border-subtle select-none">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-border-subtle">
        <Link
          href="/"
          onClick={() => setMobileSidebarOpen(false)}
          className="flex items-center gap-2.5 group"
        >
          <span
            className="h-2.5 w-2.5 rounded-full transition-colors duration-200"
            style={{ backgroundColor: activeWorkspace.themeColor }}
          />
          <span className="text-sm font-semibold tracking-tight text-slate-100">
            Kanso
          </span>
          <span className="rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider bg-accent-soft text-accent border border-accent-border transition-colors duration-200">
            {activeWorkspace.name}
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Prominent Segmented Pill Workspace Switcher */}
      <div className="px-3 pt-3 pb-2">
        <div
          role="tablist"
          aria-label="Workspace Switcher"
          className="grid grid-cols-2 gap-1 rounded-lg border border-border-subtle bg-canvas p-1"
        >
          {WORKSPACE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSlug === tab.slug;
            return (
              <button
                key={tab.slug}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => switchWorkspace(tab.slug)}
                className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-surface text-slate-100 shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-surface/40"
                }`}
                style={
                  isActive
                    ? {
                        boxShadow: `inset 0 0 0 1px ${tab.color}55`,
                      }
                    : undefined
                }
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: tab.color,
                      opacity: isActive ? 1 : 0.45,
                    }}
                  />
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{tab.label}</span>
                </span>
                <span className="ml-1 hidden text-[10px] text-slate-500 xl:inline">
                  {tab.shortcut}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Command Palette Trigger */}
      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={() => {
            setMobileSidebarOpen(false);
            setCommandOpen(true);
          }}
          className="flex w-full items-center justify-between rounded-lg border border-border-subtle bg-canvas/70 px-2.5 py-1.5 text-xs text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-200"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            <span>Quick Search</span>
          </span>
          <kbd className="rounded border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            const badgeValue =
              item.badgeKey === "inbox"
                ? activeWorkspace.inboxCount
                : item.badgeKey === "tasks"
                ? activeWorkspace.openTaskCount
                : 0;

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMobileSidebarOpen(false)}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-accent-soft text-slate-100 border border-accent-border"
                      : "text-slate-400 border border-transparent hover:bg-surface-hover hover:text-slate-100"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${
                        isActive ? "text-accent" : "text-slate-400"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>

                  {item.badgeKey === "inbox" && (
                    <span
                      className={`min-w-[20px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums transition-colors ${
                        badgeValue > 0
                          ? "bg-accent text-white"
                          : "bg-canvas text-slate-500 border border-border-subtle"
                      }`}
                    >
                      {badgeValue}
                    </span>
                  )}

                  {item.badgeKey === "tasks" && badgeValue > 0 && (
                    <span className="text-[11px] font-medium tabular-nums text-slate-500">
                      {badgeValue}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>

        {/* Collapsible Projects Section (Strictly Scoped to Active Workspace) */}
        <div>
          <div className="mb-1 flex items-center justify-between px-2">
            <button
              type="button"
              onClick={() => setProjectsExpanded((prev) => !prev)}
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300 transition-colors"
            >
              {projectsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>Projects</span>
              <span className="ml-1 font-normal text-slate-600">
                ({activeWorkspace.projects.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setProjectsExpanded(true);
                setIsAddingProject((prev) => !prev);
                setProjectError(null);
              }}
              className="rounded p-0.5 text-slate-500 hover:bg-surface-hover hover:text-slate-200 transition-colors"
              title={`New ${activeWorkspace.name} project`}
              aria-label={`New ${activeWorkspace.name} project`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {projectsExpanded && (
            <div className="space-y-0.5">
              {isAddingProject && (
                <form onSubmit={handleCreateProject} className="mb-2 px-1">
                  <div className="flex items-center gap-1 rounded-lg border border-accent-border bg-canvas px-2 py-1">
                    <input
                      type="text"
                      value={newProjectName}
                      onChange={(e) => setNewProjectName(e.target.value)}
                      placeholder={`New ${activeWorkspace.name} project...`}
                      autoFocus
                      disabled={isCreatingProject}
                      className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isCreatingProject || !newProjectName.trim()}
                      className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-white disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                  {projectError && (
                    <p className="mt-1 px-1 text-[11px] text-rose-400">
                      {projectError}
                    </p>
                  )}
                </form>
              )}

              {activeWorkspace.projects.length === 0 ? (
                <p className="px-2.5 py-2 text-xs text-slate-500">
                  No active projects in {activeWorkspace.name}.
                </p>
              ) : (
                activeWorkspace.projects.map((project) => {
                  const href = `/projects/${project.id}`;
                  const isActive = pathname === href;
                  return (
                    <Link
                      key={project.id}
                      href={href}
                      onClick={() => setMobileSidebarOpen(false)}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
                        isActive
                          ? "bg-accent-soft text-slate-100 border border-accent-border"
                          : "text-slate-400 border border-transparent hover:bg-surface-hover hover:text-slate-100"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: project.color }}
                        />
                        <FolderKanban className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{project.name}</span>
                      </span>
                      <span className="ml-2 text-[11px] tabular-nums text-slate-500">
                        {project.noteCount + project.taskCount}
                      </span>
                    </Link>
                  );
                })
              )}

              {/* Collapsible Archived Projects per active workspace */}
              {activeWorkspace.archivedProjects.length > 0 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setArchivedExpanded((prev) => !prev)}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-surface-hover hover:text-slate-300"
                  >
                    <Archive className="h-3 w-3" />
                    <span>
                      Archived ({activeWorkspace.archivedProjects.length})
                    </span>
                    {archivedExpanded ? (
                      <ChevronDown className="ml-auto h-3 w-3" />
                    ) : (
                      <ChevronRight className="ml-auto h-3 w-3" />
                    )}
                  </button>

                  {archivedExpanded && (
                    <div className="mt-0.5 space-y-0.5">
                      {activeWorkspace.archivedProjects.map((project) => {
                        const href = `/projects/${project.id}`;
                        const isActive = pathname === href;
                        return (
                          <Link
                            key={project.id}
                            href={href}
                            onClick={() => setMobileSidebarOpen(false)}
                            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                              isActive
                                ? "bg-accent-soft text-slate-100 border border-accent-border"
                                : "text-slate-500 border border-transparent hover:bg-surface-hover hover:text-slate-300"
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full opacity-50"
                                style={{ backgroundColor: project.color }}
                              />
                              <span className="truncate">{project.name}</span>
                            </span>
                            <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-600">
                              Arc
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </nav>

      {/* Footer Actions & Status */}
      <div className="border-t border-border-subtle px-3 py-2.5 space-y-2">
        <div className="flex items-center gap-1">
          <a
            href={`/api/export?workspace=${activeSlug}`}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-accent-border hover:text-accent"
            title={`Export ${activeWorkspace.name} Markdown backup (.zip)`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .zip</span>
          </a>

          <button
            type="button"
            onClick={() => {
              setMobileSidebarOpen(false);
              setShortcutsOpen(true);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-canvas text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>

          {authEnabled && (
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.replace("/login");
                router.refresh();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-canvas text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
              title="Lock Kanso"
              aria-label="Lock Kanso"
            >
              <Lock className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                dbConnected ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span>{dbConnected ? "PostgreSQL synced" : "DB not configured"}</span>
          </span>
          <span className="font-mono text-[10px] text-slate-600">
            ⌥1 / ⌥2
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed 240px Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-60">
        {sidebarContent}
      </aside>

      {/* Mobile Collapsible Drawer */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 max-w-[82vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
