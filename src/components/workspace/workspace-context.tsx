"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { setActiveWorkspaceAction } from "@/app/actions/workspace";
import {
  WORKSPACE_COOKIE_NAME,
  type ProjectSummary,
  type ShellBootstrapData,
  type WorkspaceSlug,
  type WorkspaceSummary,
} from "@/lib/workspace";

export interface FocusSession {
  taskId: string;
  title: string;
  timeBlock: string | null;
  durationSec: number;
  startedAt: number;
}

function parseDurationFromTimeBlock(timeBlock: string | null): number {
  if (!timeBlock) return 25 * 60;
  const match = timeBlock.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return 25 * 60;
  const startMins = Number(match[1]) * 60 + Number(match[2]);
  const endMins = Number(match[3]) * 60 + Number(match[4]);
  const diff = endMins - startMins;
  if (diff >= 5 && diff <= 240) {
    return diff * 60;
  }
  return 25 * 60;
}

interface WorkspaceContextValue {
  activeSlug: WorkspaceSlug;
  activeWorkspace: WorkspaceSummary;
  workspaces: Record<WorkspaceSlug, WorkspaceSummary>;
  dbConnected: boolean;
  authEnabled: boolean;
  isSwitching: boolean;
  isMobileSidebarOpen: boolean;
  isCommandOpen: boolean;
  isShortcutsOpen: boolean;
  focusSession: FocusSession | null;
  switchWorkspace: (slug: WorkspaceSlug) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  startFocusTimer: (task: {
    id: string;
    title: string;
    timeBlock: string | null;
  }) => void;
  stopFocusTimer: () => void;
  adjustInboxCount: (slug: WorkspaceSlug, delta: number) => void;
  incrementInboxCount: (slug: WorkspaceSlug) => void;
  adjustTaskCount: (slug: WorkspaceSlug, delta: number) => void;
  incrementTaskCount: (slug: WorkspaceSlug) => void;
  appendProject: (slug: WorkspaceSlug, project: ProjectSummary) => void;
  registerQuickCaptureInput: (el: HTMLInputElement | null) => void;
  focusQuickCapture: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  initialData,
  children,
}: {
  initialData: ShellBootstrapData;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [activeSlug, setActiveSlug] = useState<WorkspaceSlug>(
    initialData.activeSlug
  );
  const [optimisticWorkspaces, setOptimisticWorkspaces] = useState<{
    base: Record<WorkspaceSlug, WorkspaceSummary>;
    data: Record<WorkspaceSlug, WorkspaceSummary>;
  } | null>(null);
  const [isSwitching, startTransition] = useTransition();
  const [isMobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isCommandOpen, setCommandOpen] = useState(false);
  const [isShortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusSession, setFocusSession] = useState<FocusSession | null>(null);
  const quickCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const pendingChordRef = useRef<{ key: string; at: number } | null>(null);

  const workspaces =
    optimisticWorkspaces && optimisticWorkspaces.base === initialData.workspaces
      ? optimisticWorkspaces.data
      : initialData.workspaces;

  useEffect(() => {
    document.documentElement.dataset.workspace = activeSlug;
  }, [activeSlug]);

  const switchWorkspace = useCallback(
    (nextSlug: WorkspaceSlug) => {
      if (nextSlug === activeSlug) return;

      setActiveSlug(nextSlug);
      setFocusSession(null);
      document.documentElement.dataset.workspace = nextSlug;
      document.cookie = `${WORKSPACE_COOKIE_NAME}=${nextSlug}; path=/; max-age=31536000; samesite=lax`;

      startTransition(() => {
        void setActiveWorkspaceAction(nextSlug).finally(() => {
          router.refresh();
        });
      });
    },
    [activeSlug, router]
  );

  const updateOptimisticWorkspaces = useCallback(
    (
      updater: (
        current: Record<WorkspaceSlug, WorkspaceSummary>
      ) => Record<WorkspaceSlug, WorkspaceSummary>
    ) => {
      setOptimisticWorkspaces((prev) => {
        const current =
          prev && prev.base === initialData.workspaces
            ? prev.data
            : initialData.workspaces;
        return {
          base: initialData.workspaces,
          data: updater(current),
        };
      });
    },
    [initialData.workspaces]
  );

  const adjustInboxCount = useCallback(
    (slug: WorkspaceSlug, delta: number) => {
      updateOptimisticWorkspaces((prev) => ({
        ...prev,
        [slug]: {
          ...prev[slug],
          inboxCount: Math.max(0, prev[slug].inboxCount + delta),
        },
      }));
    },
    [updateOptimisticWorkspaces]
  );

  const incrementInboxCount = useCallback(
    (slug: WorkspaceSlug) => {
      adjustInboxCount(slug, 1);
    },
    [adjustInboxCount]
  );

  const adjustTaskCount = useCallback(
    (slug: WorkspaceSlug, delta: number) => {
      updateOptimisticWorkspaces((prev) => ({
        ...prev,
        [slug]: {
          ...prev[slug],
          openTaskCount: Math.max(0, prev[slug].openTaskCount + delta),
        },
      }));
    },
    [updateOptimisticWorkspaces]
  );

  const incrementTaskCount = useCallback(
    (slug: WorkspaceSlug) => {
      adjustTaskCount(slug, 1);
    },
    [adjustTaskCount]
  );

  const appendProject = useCallback(
    (slug: WorkspaceSlug, project: ProjectSummary) => {
      updateOptimisticWorkspaces((prev) => ({
        ...prev,
        [slug]: {
          ...prev[slug],
          projects: [...prev[slug].projects, project],
        },
      }));
    },
    [updateOptimisticWorkspaces]
  );

  const registerQuickCaptureInput = useCallback((el: HTMLInputElement | null) => {
    quickCaptureInputRef.current = el;
  }, []);

  const focusQuickCapture = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    requestAnimationFrame(() => {
      quickCaptureInputRef.current?.focus();
    });
  }, []);

  const startFocusTimer = useCallback(
    (task: { id: string; title: string; timeBlock: string | null }) => {
      setFocusSession({
        taskId: task.id,
        title: task.title,
        timeBlock: task.timeBlock,
        durationSec: parseDurationFromTimeBlock(task.timeBlock),
        startedAt: Date.now(),
      });
    },
    []
  );

  const stopFocusTimer = useCallback(() => {
    setFocusSession(null);
  }, []);

  // Global keyboard shortcuts (Alt+1/2, Cmd/Ctrl+K, C, G+I/T/N/K, ?)
  useEffect(() => {
    function isTypingTarget(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return (
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        el.isContentEditable
      );
    }

    function handleKeyDown(event: KeyboardEvent) {
      // Workspace switches always work
      if (event.altKey && !event.metaKey && !event.ctrlKey) {
        if (event.code === "Digit1" || event.key === "1") {
          event.preventDefault();
          switchWorkspace("work");
          return;
        }
        if (event.code === "Digit2" || event.key === "2") {
          event.preventDefault();
          switchWorkspace("personal");
          return;
        }
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShortcutsOpen(false);
        setCommandOpen((open) => !open);
        return;
      }

      if (event.key === "Escape") {
        setCommandOpen(false);
        setShortcutsOpen(false);
        setMobileSidebarOpen(false);
        pendingChordRef.current = null;
        return;
      }

      // Single-key Linear-style shortcuts (only outside text fields)
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      const now = Date.now();

      if (pendingChordRef.current && now - pendingChordRef.current.at < 900) {
        const first = pendingChordRef.current.key;
        pendingChordRef.current = null;
        if (first === "g") {
          if (key === "i") {
            event.preventDefault();
            router.push("/inbox");
            return;
          }
          if (key === "t") {
            event.preventDefault();
            router.push("/");
            return;
          }
          if (key === "n") {
            event.preventDefault();
            router.push("/notes");
            return;
          }
          if (key === "k") {
            event.preventDefault();
            router.push("/tasks");
            return;
          }
        }
      }

      if (key === "g") {
        pendingChordRef.current = { key: "g", at: now };
        return;
      }

      if (key === "c") {
        event.preventDefault();
        focusQuickCapture();
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        setCommandOpen(false);
        setShortcutsOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [switchWorkspace, focusQuickCapture, router]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      activeSlug,
      activeWorkspace: workspaces[activeSlug],
      workspaces,
      dbConnected: initialData.dbConnected,
      authEnabled: initialData.authEnabled,
      isSwitching,
      isMobileSidebarOpen,
      isCommandOpen,
      isShortcutsOpen,
      focusSession,
      switchWorkspace,
      setMobileSidebarOpen,
      setCommandOpen,
      setShortcutsOpen,
      startFocusTimer,
      stopFocusTimer,
      adjustInboxCount,
      incrementInboxCount,
      adjustTaskCount,
      incrementTaskCount,
      appendProject,
      registerQuickCaptureInput,
      focusQuickCapture,
    }),
    [
      activeSlug,
      workspaces,
      initialData.dbConnected,
      initialData.authEnabled,
      isSwitching,
      isMobileSidebarOpen,
      isCommandOpen,
      isShortcutsOpen,
      focusSession,
      switchWorkspace,
      startFocusTimer,
      stopFocusTimer,
      adjustInboxCount,
      incrementInboxCount,
      adjustTaskCount,
      incrementTaskCount,
      appendProject,
      registerQuickCaptureInput,
      focusQuickCapture,
    ]
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within WorkspaceProvider.");
  }
  return ctx;
}
