"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  CornerDownLeft,
  FileText,
  FolderKanban,
  Inbox,
  Loader2,
  Pin,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace/workspace-context";

interface SearchNoteHit {
  id: string;
  title: string;
  excerpt: string;
  isInbox: boolean;
  isPinned: boolean;
  project: { name: string; color: string } | null;
}

interface SearchTaskHit {
  id: string;
  title: string;
  isDone: boolean;
  timeBlock: string | null;
  noteId: string | null;
  project: { name: string; color: string } | null;
}

interface SearchProjectHit {
  id: string;
  name: string;
  color: string;
}

interface SearchPayload {
  notes: SearchNoteHit[];
  tasks: SearchTaskHit[];
  projects: SearchProjectHit[];
}

interface CommandItem {
  id: string;
  section: "Notes" | "Tasks" | "Projects" | "Actions";
  title: string;
  subtitle?: string;
  badge?: string;
  dotColor?: string;
  icon: "note" | "inbox" | "pin" | "task" | "done" | "project" | "today" | "switch" | "capture";
  shortcut?: string;
  onSelect: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    activeSlug,
    activeWorkspace,
    isCommandOpen,
    setCommandOpen,
    switchWorkspace,
    focusQuickCapture,
  } = useWorkspace();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchPayload>({
    notes: [],
    tasks: [],
    projects: [],
  });
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch strictly workspace-isolated search results whenever modal opens or query changes
  useEffect(() => {
    if (!isCommandOpen) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({
          q: query.trim(),
          workspace: activeSlug,
        });
        const response = await fetch(`/api/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = (await response.json()) as SearchPayload;
        setResults({
          notes: data.notes ?? [],
          tasks: data.tasks ?? [],
          projects: data.projects ?? [],
        });
        setSelectedIndex(0);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setResults({ notes: [], tasks: [], projects: [] });
        }
      } finally {
        setIsLoading(false);
      }
    }, query.trim() ? 140 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isCommandOpen, query, activeSlug]);

  // Focus input cleanly when opened
  useEffect(() => {
    if (!isCommandOpen) return;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [isCommandOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const closeAndGo = (href: string) => {
      setCommandOpen(false);
      setQuery("");
      router.push(href);
    };

    const list: CommandItem[] = [];

    for (const note of results.notes) {
      const targetHref = note.isInbox
        ? `/inbox?noteId=${note.id}`
        : `/notes?noteId=${note.id}`;
      list.push({
        id: `note-${note.id}`,
        section: "Notes",
        title: note.title || "Untitled Note",
        subtitle: note.excerpt || undefined,
        badge: note.isInbox ? "Inbox" : note.project?.name,
        dotColor: note.project?.color,
        icon: note.isPinned ? "pin" : note.isInbox ? "inbox" : "note",
        onSelect: () => closeAndGo(targetHref),
      });
    }

    for (const task of results.tasks) {
      list.push({
        id: `task-${task.id}`,
        section: "Tasks",
        title: task.title,
        subtitle: task.project?.name,
        badge: task.timeBlock ?? (task.isDone ? "Done" : "Open"),
        dotColor: task.project?.color,
        icon: task.isDone ? "done" : "task",
        onSelect: () =>
          closeAndGo(task.noteId ? `/notes?noteId=${task.noteId}` : "/tasks"),
      });
    }

    for (const project of results.projects) {
      list.push({
        id: `project-${project.id}`,
        section: "Projects",
        title: project.name,
        dotColor: project.color,
        icon: "project",
        onSelect: () => closeAndGo(`/projects/${project.id}`),
      });
    }

    const q = query.trim().toLowerCase();
    const actions: CommandItem[] = [
      {
        id: "act-capture",
        section: "Actions",
        title: `Quick Capture to ${activeWorkspace.name}`,
        subtitle: "Jump directly to the Quick Capture input",
        icon: "capture",
        onSelect: () => {
          setCommandOpen(false);
          setQuery("");
          focusQuickCapture();
        },
      },
      {
        id: "act-inbox",
        section: "Actions",
        title: `Go to ${activeWorkspace.name} Inbox`,
        badge: `${activeWorkspace.inboxCount} items`,
        icon: "inbox",
        onSelect: () => closeAndGo("/inbox"),
      },
      {
        id: "act-today",
        section: "Actions",
        title: "Go to Today Dashboard",
        icon: "today",
        onSelect: () => closeAndGo("/"),
      },
      {
        id: "act-notes",
        section: "Actions",
        title: `Go to ${activeWorkspace.name} All Notes`,
        icon: "note",
        onSelect: () => closeAndGo("/notes"),
      },
      {
        id: "act-tasks",
        section: "Actions",
        title: `Go to ${activeWorkspace.name} Tasks`,
        icon: "task",
        onSelect: () => closeAndGo("/tasks"),
      },
      {
        id: "act-switch",
        section: "Actions",
        title: `Switch Workspace to ${activeSlug === "work" ? "Personal" : "Work"}`,
        shortcut: activeSlug === "work" ? "⌥2" : "⌥1",
        icon: "switch",
        onSelect: () => {
          switchWorkspace(activeSlug === "work" ? "personal" : "work");
          setCommandOpen(false);
          setQuery("");
        },
      },
    ];

    for (const action of actions) {
      if (!q || action.title.toLowerCase().includes(q)) {
        list.push(action);
      }
    }

    return list;
  }, [
    results,
    query,
    activeSlug,
    activeWorkspace.name,
    activeWorkspace.inboxCount,
    router,
    setCommandOpen,
    switchWorkspace,
    focusQuickCapture,
  ]);

  if (!isCommandOpen) return null;

  const safeSelectedIndex =
    items.length === 0 ? 0 : Math.min(selectedIndex, items.length - 1);

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((prev) =>
        items.length ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      items[safeSelectedIndex]?.onSelect();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setCommandOpen(false);
      setQuery("");
    }
  }

  // Group items while preserving flat index for keyboard highlight
  const sections: CommandItem["section"][] = [
    "Notes",
    "Tasks",
    "Projects",
    "Actions",
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[10vh] sm:px-4 sm:pt-[12vh]"
      onKeyDown={handleKeyDown}
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={() => {
          setCommandOpen(false);
          setQuery("");
        }}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
        className="relative z-10 flex max-h-[75vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-border-subtle px-4 py-3">
          {isLoading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-accent" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={`Search ${activeWorkspace.name} notes, tasks, projects...`}
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <span
            className="hidden shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline-flex"
            style={{
              borderColor: `${activeWorkspace.themeColor}55`,
              backgroundColor: `${activeWorkspace.themeColor}1F`,
              color: activeWorkspace.themeColor,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: activeWorkspace.themeColor }}
            />
            {activeWorkspace.name} only
          </span>
          <button
            type="button"
            onClick={() => {
              setCommandOpen(false);
              setQuery("");
            }}
            className="rounded-md p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grouped Search Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No results in <span className="text-slate-300">{activeWorkspace.name}</span>{" "}
              for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            sections.map((section) => {
              const sectionItems = items
                .map((item, flatIndex) => ({ item, flatIndex }))
                .filter(({ item }) => item.section === section);

              if (sectionItems.length === 0) return null;

              return (
                <div key={section}>
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {section}
                  </p>
                  <div className="space-y-0.5">
                    {sectionItems.map(({ item, flatIndex }) => {
                      const isSelected = flatIndex === safeSelectedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setSelectedIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                            isSelected
                              ? "bg-accent-soft text-slate-100 border border-accent-border"
                              : "text-slate-300 border border-transparent hover:bg-surface-hover"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <CommandIcon
                              kind={item.icon}
                              activeSlug={activeSlug}
                              dotColor={item.dotColor}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">
                                <HighlightMatch text={item.title} query={query} />
                              </p>
                              {item.subtitle && (
                                <p className="truncate text-xs text-slate-500">
                                  <HighlightMatch
                                    text={item.subtitle}
                                    query={query}
                                  />
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {item.badge && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-1.5 py-0.5 text-[11px] text-slate-400">
                                {item.section === "Tasks" &&
                                  item.badge.includes(":") && (
                                    <Clock className="h-2.5 w-2.5 text-accent" />
                                  )}
                                {item.badge}
                              </span>
                            )}
                            {item.shortcut && (
                              <kbd className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                {item.shortcut}
                              </kbd>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Keyboard Navigation Footer */}
        <div className="flex items-center justify-between border-t border-border-subtle bg-canvas/60 px-4 py-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border-subtle bg-surface px-1 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" />
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border-subtle bg-surface px-1 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>
              Close
            </span>
          </div>
          <span>Isolated to {activeWorkspace.name}</span>
        </div>
      </div>
    </div>
  );
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length <= 1) return <>{text}</>;

  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark
            key={idx}
            className="rounded bg-accent-soft px-0.5 text-accent"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

function CommandIcon({
  kind,
  activeSlug,
  dotColor,
}: {
  kind: CommandItem["icon"];
  activeSlug: "work" | "personal";
  dotColor?: string;
}) {
  switch (kind) {
    case "inbox":
      return <Inbox className="h-4 w-4 shrink-0 text-accent" />;
    case "pin":
      return <Pin className="h-4 w-4 shrink-0 text-accent" />;
    case "note":
      return <FileText className="h-4 w-4 shrink-0 text-slate-400" />;
    case "task":
      return <CheckSquare className="h-4 w-4 shrink-0 text-accent" />;
    case "done":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
    case "project":
      return (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: dotColor ?? "var(--accent)" }}
          />
        </span>
      );
    case "today":
      return <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" />;
    case "capture":
      return <Sparkles className="h-4 w-4 shrink-0 text-accent" />;
    case "switch":
      return activeSlug === "work" ? (
        <User className="h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <Briefcase className="h-4 w-4 shrink-0 text-blue-400" />
      );
    default:
      return <FolderKanban className="h-4 w-4 shrink-0 text-slate-400" />;
  }
}
