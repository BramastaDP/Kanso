"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CheckSquare,
  FileText,
  Inbox,
  Loader2,
  Pin,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { createNoteAction } from "@/app/actions/notes";
import { MarkdownEditor } from "@/components/notes/markdown-editor";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { formatRelativeTime } from "@/lib/date-helpers";
import type { WorkspaceNoteLinkOption } from "@/lib/markdown-helpers";
import type {
  LinkedTaskItem,
  NoteRecord,
  WorkspaceTaskOption,
} from "@/lib/note-types";

interface InboxTriageWorkspaceProps {
  mode: "inbox" | "all";
  initialNotes: NoteRecord[];
  availableTasks: WorkspaceTaskOption[];
  workspaceNoteLinks: WorkspaceNoteLinkOption[];
  initialSelectedNoteId?: string | null;
}

type AllNotesFilter = "all" | "pinned" | "inbox" | "projects";

function stripMarkdownPreview(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[-*]\s+\[[ xX]\]\s+/g, "")
    .replace(/[`*_>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
}

export function InboxTriageWorkspace({
  mode,
  initialNotes,
  availableTasks,
  workspaceNoteLinks,
  initialSelectedNoteId,
}: InboxTriageWorkspaceProps) {
  const router = useRouter();
  const isHydrated = useIsHydrated();
  const {
    activeSlug,
    activeWorkspace,
    adjustInboxCount,
    incrementTaskCount,
  } = useWorkspace();

  // Keep optimistic note edits anchored to the current server snapshot without useEffect
  const [notesState, setNotesState] = useState<{
    base: NoteRecord[];
    items: NoteRecord[];
  } | null>(null);

  const notes =
    notesState && notesState.base === initialNotes
      ? notesState.items
      : initialNotes;

  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedNoteId ?? initialNotes[0]?.id ?? null
  );
  const [mobileShowEditor, setMobileShowEditor] = useState(
    Boolean(initialSelectedNoteId)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [allFilter, setAllFilter] = useState<AllNotesFilter>("all");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCreating, startCreateTransition] = useTransition();

  function updateNotes(updater: (current: NoteRecord[]) => NoteRecord[]) {
    setNotesState((prev) => {
      const current =
        prev && prev.base === initialNotes ? prev.items : initialNotes;
      return { base: initialNotes, items: updater(current) };
    });
  }

  function showToast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 2800);
  }

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (mode === "all") {
        if (allFilter === "pinned" && !note.isPinned) return false;
        if (allFilter === "inbox" && !note.isInbox) return false;
        if (allFilter === "projects" && !note.projectId) return false;
      }

      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.contentMd.toLowerCase().includes(q) ||
        (note.project?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [notes, searchQuery, mode, allFilter]);

  // Ensure selected note always resolves to an existing note in the current list
  const selectedNote =
    filteredNotes.find((n) => n.id === selectedId) ??
    notes.find((n) => n.id === selectedId) ??
    filteredNotes[0] ??
    null;

  // Linear-style J / K keyboard navigation through the note list
  useEffect(() => {
    function handleListNav(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (filteredNotes.length < 2) return;
      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k") return;

      event.preventDefault();
      const currentIdx = filteredNotes.findIndex(
        (item) => item.id === selectedNote?.id
      );
      const nextIdx =
        key === "j"
          ? (currentIdx + 1) % filteredNotes.length
          : (currentIdx - 1 + filteredNotes.length) % filteredNotes.length;
      setSelectedId(filteredNotes[nextIdx].id);
    }

    window.addEventListener("keydown", handleListNav);
    return () => window.removeEventListener("keydown", handleListNav);
  }, [filteredNotes, selectedNote?.id]);

  function handleSelectNote(id: string) {
    setSelectedId(id);
    setMobileShowEditor(true);
  }

  function handleCreateNote() {
    startCreateTransition(async () => {
      const result = await createNoteAction({
        workspaceSlug: activeSlug,
        isInbox: mode === "inbox",
        title: "Untitled Note",
      });

      if (!result.ok) {
        showToast(result.error);
        return;
      }

      updateNotes((prev) => [result.note, ...prev]);
      setSelectedId(result.note.id);
      setMobileShowEditor(true);
      if (result.note.isInbox) {
        adjustInboxCount(activeSlug, 1);
      }
      router.refresh();
    });
  }

  function handleNoteSaved(patch: {
    id: string;
    title: string;
    contentMd: string;
    updatedAt: string;
  }) {
    updateNotes((prev) =>
      prev.map((note) =>
        note.id === patch.id
          ? {
              ...note,
              title: patch.title,
              contentMd: patch.contentMd,
              updatedAt: patch.updatedAt,
            }
          : note
      )
    );
  }

  function handleNoteMoved(payload: {
    id: string;
    wasInbox: boolean;
    isInbox: boolean;
    project: { id: string; name: string; color: string } | null;
  }) {
    if (payload.wasInbox && !payload.isInbox) {
      adjustInboxCount(activeSlug, -1);
    } else if (!payload.wasInbox && payload.isInbox) {
      adjustInboxCount(activeSlug, 1);
    }

    if (mode === "inbox" && !payload.isInbox) {
      const remaining = notes.filter((n) => n.id !== payload.id);
      updateNotes(() => remaining);
      setSelectedId(remaining[0]?.id ?? null);
      if (remaining.length === 0) {
        setMobileShowEditor(false);
      }
      showToast(
        payload.project
          ? `Moved to ${payload.project.name}`
          : "Triaged out of Inbox"
      );
    } else {
      updateNotes((prev) =>
        prev.map((note) =>
          note.id === payload.id
            ? {
                ...note,
                isInbox: payload.isInbox,
                projectId: payload.project?.id ?? null,
                project: payload.project,
              }
            : note
        )
      );
      showToast(
        payload.isInbox
          ? `Returned to ${activeWorkspace.name} Inbox`
          : payload.project
          ? `Moved to ${payload.project.name}`
          : "Project removed"
      );
    }

    router.refresh();
  }

  function handleNotePinned(id: string, isPinned: boolean) {
    updateNotes((prev) =>
      prev.map((note) => (note.id === id ? { ...note, isPinned } : note))
    );
    showToast(isPinned ? "Pinned to Today Dashboard" : "Unpinned note");
    router.refresh();
  }

  function handleNoteDeleted(id: string, wasInbox: boolean) {
    const remaining = notes.filter((note) => note.id !== id);
    updateNotes(() => remaining);
    setSelectedId(remaining[0]?.id ?? null);
    if (remaining.length === 0) {
      setMobileShowEditor(false);
    }
    if (wasInbox) {
      adjustInboxCount(activeSlug, -1);
    }
    showToast("Note deleted");
    router.refresh();
  }

  function handleTaskLinked(
    noteId: string,
    task: LinkedTaskItem,
    createdNew: boolean
  ) {
    updateNotes((prev) =>
      prev.map((note) => {
        if (note.id !== noteId) return note;
        const exists = note.tasks.some((t) => t.id === task.id);
        return exists
          ? note
          : { ...note, tasks: [task, ...note.tasks] };
      })
    );
    if (createdNew) {
      incrementTaskCount(activeSlug);
    }
    showToast(createdNew ? "Task created & linked" : "Task linked to note");
    router.refresh();
  }

  function handleTaskUnlinked(noteId: string, taskId: string) {
    updateNotes((prev) =>
      prev.map((note) =>
        note.id === noteId
          ? { ...note, tasks: note.tasks.filter((t) => t.id !== taskId) }
          : note
      )
    );
    showToast("Task unlinked");
    router.refresh();
  }

  return (
    <div className="relative flex h-[calc(100vh-8.1rem)] min-h-[480px] w-full overflow-hidden lg:h-[calc(100vh-4.1rem)]">
      {/* Pane 2: Inbox / Notes List */}
      <section
        className={`${
          mobileShowEditor ? "hidden lg:flex" : "flex"
        } w-full shrink-0 flex-col border-r border-border-subtle bg-surface/40 lg:w-80 xl:w-[340px]`}
      >
        {/* List Header */}
        <div className="border-b border-border-subtle px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {mode === "inbox" ? (
                <Inbox className="h-4 w-4 text-accent" />
              ) : (
                <FileText className="h-4 w-4 text-accent" />
              )}
              <h1 className="text-sm font-semibold text-slate-100">
                {mode === "inbox"
                  ? `${activeWorkspace.name} Inbox`
                  : `${activeWorkspace.name} Notes`}
              </h1>
              <span className="rounded-full border border-accent-border bg-accent-soft px-2 py-0.5 text-[11px] font-semibold tabular-nums text-accent">
                {filteredNotes.length}
              </span>
            </div>

            <button
              type="button"
              disabled={isCreating}
              onClick={handleCreateNote}
              className="flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-accent-border hover:text-accent disabled:opacity-50"
              title="Create new note"
            >
              {isCreating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>New</span>
            </button>
          </div>

          {/* Inline Filter Input */}
          <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                mode === "inbox" ? "Filter inbox notes..." : "Filter notes..."
              }
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          {/* Filter Tabs for All Notes mode */}
          {mode === "all" && (
            <div className="flex items-center gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "pinned", label: "Pinned" },
                  { id: "inbox", label: "Inbox" },
                  { id: "projects", label: "Projects" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAllFilter(tab.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    allFilter === tab.id
                      ? "bg-accent-soft text-accent border border-accent-border"
                      : "text-slate-400 border border-transparent hover:bg-surface-hover hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Note Cards */}
        <div className="flex-1 overflow-y-auto divide-y divide-border-subtle/60">
          {filteredNotes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-accent-border bg-accent-soft text-accent">
                {mode === "inbox" ? (
                  <Sparkles className="h-5 w-5" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
              </div>
              <p className="mt-3 text-sm font-medium text-slate-200">
                {mode === "inbox"
                  ? `${activeWorkspace.name} Inbox Zero`
                  : "No matching notes"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {mode === "inbox"
                  ? "Every captured thought has been triaged. Use Quick Capture above whenever a new idea lands."
                  : "Create a new note or adjust your filter."}
              </p>
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isSelected = selectedNote?.id === note.id;
              const excerpt = stripMarkdownPreview(note.contentMd);

              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => handleSelectNote(note.id)}
                  className={`relative flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors ${
                    isSelected
                      ? "bg-surface text-slate-100"
                      : "text-slate-300 hover:bg-surface/60"
                  }`}
                >
                  {isSelected && (
                    <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" />
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-1 text-sm font-medium text-slate-100">
                      {note.title || "Untitled Note"}
                    </h2>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {note.isPinned && (
                        <Pin className="h-3 w-3 text-accent" />
                      )}
                      {isHydrated && (
                        <span className="text-[11px] text-slate-500">
                          {formatRelativeTime(note.updatedAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">
                    {excerpt || "Empty note — click to start writing..."}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                    {note.isInbox ? (
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
                        Inbox
                      </span>
                    ) : note.project ? (
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: note.project.color }}
                        />
                        <span className="truncate max-w-[140px]">
                          {note.project.name}
                        </span>
                      </span>
                    ) : null}

                    {note.tasks.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <CheckSquare className="h-3 w-3 text-accent" />
                        <span>
                          {note.tasks.length}{" "}
                          {note.tasks.length === 1 ? "task" : "tasks"}
                        </span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Pane 3: Markdown Editor */}
      <section
        className={`${
          mobileShowEditor ? "flex" : "hidden lg:flex"
        } min-w-0 flex-1 flex-col`}
      >
        {selectedNote ? (
          <MarkdownEditor
            key={selectedNote.id}
            note={selectedNote}
            workspaceSlug={activeSlug}
            workspaceName={activeWorkspace.name}
            projects={activeWorkspace.projects}
            availableTasks={availableTasks}
            workspaceNoteLinks={workspaceNoteLinks}
            onBackMobile={() => setMobileShowEditor(false)}
            onSelectLocalNote={(targetNoteId) => {
              if (notes.some((item) => item.id === targetNoteId)) {
                setSelectedId(targetNoteId);
                setMobileShowEditor(true);
              }
            }}
            onNoteSaved={handleNoteSaved}
            onNoteMoved={handleNoteMoved}
            onNotePinned={handleNotePinned}
            onNoteDeleted={handleNoteDeleted}
            onTaskLinked={handleTaskLinked}
            onTaskUnlinked={handleTaskUnlinked}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-surface text-accent">
              {mode === "inbox" ? (
                <Inbox className="h-6 w-6" />
              ) : (
                <FileText className="h-6 w-6" />
              )}
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-100">
              {mode === "inbox"
                ? `All clear in ${activeWorkspace.name} Inbox`
                : `No note selected`}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
              Capture a quick note in the bar above or click{" "}
              <span className="text-slate-200">New</span> to start writing in
              Markdown.
            </p>
            <button
              type="button"
              onClick={handleCreateNote}
              disabled={isCreating}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create {activeWorkspace.name} Note</span>
            </button>
          </div>
        )}
      </section>

      {/* Subtle Floating Toast */}
      {toastMessage && (
        <div
          role="status"
          className="pointer-events-none fixed right-5 bottom-5 z-40 flex items-center gap-2 rounded-lg border border-accent-border bg-surface px-3.5 py-2 text-xs font-medium text-slate-100 shadow-2xl"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
