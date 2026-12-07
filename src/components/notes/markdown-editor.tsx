"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Archive,
  ArrowLeft,
  Bold,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Clock,
  Code,
  Columns2,
  Eye,
  FileText,
  FolderInput,
  Heading1,
  Heading2,
  Inbox,
  Italic,
  Link2,
  List,
  ListChecks,
  Loader2,
  PenLine,
  Pin,
  Plus,
  Quote,
  Slash,
  Trash2,
  Unlink,
} from "lucide-react";
import {
  deleteNoteAction,
  linkNoteToTaskAction,
  moveNoteToProjectAction,
  togglePinNoteAction,
  unlinkTaskFromNoteAction,
  updateNoteAction,
} from "@/app/actions/notes";
import {
  SLASH_COMMANDS,
  toggleMarkdownCheckboxAtLine,
  transformWikiLinksForPreview,
  type WorkspaceNoteLinkOption,
} from "@/lib/markdown-helpers";
import type {
  LinkedTaskItem,
  NoteRecord,
  WorkspaceTaskOption,
} from "@/lib/note-types";
import type { ProjectSummary, WorkspaceSlug } from "@/lib/workspace";

type EditorMode = "write" | "split" | "preview";
type SaveStatus = "saved" | "unsaved" | "saving" | "error";

interface InlineTriggerMenu {
  kind: "slash" | "wiki";
  startIndex: number;
  query: string;
}

interface MarkdownEditorProps {
  note: NoteRecord;
  workspaceSlug: WorkspaceSlug;
  workspaceName: string;
  projects: ProjectSummary[];
  availableTasks: WorkspaceTaskOption[];
  workspaceNoteLinks: WorkspaceNoteLinkOption[];
  onBackMobile?: () => void;
  onSelectLocalNote?: (noteId: string) => void;
  onNoteSaved: (patch: { id: string; title: string; contentMd: string; updatedAt: string }) => void;
  onNoteMoved: (payload: {
    id: string;
    wasInbox: boolean;
    isInbox: boolean;
    project: { id: string; name: string; color: string } | null;
  }) => void;
  onNotePinned: (id: string, isPinned: boolean) => void;
  onNoteDeleted: (id: string, wasInbox: boolean) => void;
  onTaskLinked: (noteId: string, task: LinkedTaskItem, createdNew: boolean) => void;
  onTaskUnlinked: (noteId: string, taskId: string) => void;
}

export function MarkdownEditor({
  note,
  workspaceSlug,
  workspaceName,
  projects,
  availableTasks,
  workspaceNoteLinks,
  onBackMobile,
  onSelectLocalNote,
  onNoteSaved,
  onNoteMoved,
  onNotePinned,
  onNoteDeleted,
  onTaskLinked,
  onTaskUnlinked,
}: MarkdownEditorProps) {
  const router = useRouter();
  const [title, setTitle] = useState(note.title);
  const [contentMd, setContentMd] = useState(note.contentMd);
  const [editorMode, setEditorMode] = useState<EditorMode>("split");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [isProjectMenuOpen, setProjectMenuOpen] = useState(false);
  const [isTaskMenuOpen, setTaskMenuOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskTimeBlock, setNewTaskTimeBlock] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Slash command (`/`) & Wiki-link (`[[`) inline menu state
  const [triggerMenu, setTriggerMenu] = useState<InlineTriggerMenu | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);

  const [isActionPending, startActionTransition] = useTransition();

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const projectMenuRef = useRef<HTMLDivElement>(null);
  const taskMenuRef = useRef<HTMLDivElement>(null);
  const latestSavedRef = useRef({ title: note.title, contentMd: note.contentMd });
  const latestDraftRef = useRef({ title: note.title, contentMd: note.contentMd });
  const isDeletedRef = useRef(false);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (
        isProjectMenuOpen &&
        projectMenuRef.current &&
        !projectMenuRef.current.contains(target)
      ) {
        setProjectMenuOpen(false);
      }
      if (
        isTaskMenuOpen &&
        taskMenuRef.current &&
        !taskMenuRef.current.contains(target)
      ) {
        setTaskMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isProjectMenuOpen, isTaskMenuOpen]);

  // Reset two-step delete confirmation after 3.5 seconds
  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const persistNote = useCallback(
    async (nextTitle: string, nextContent: string) => {
      if (
        nextTitle === latestSavedRef.current.title &&
        nextContent === latestSavedRef.current.contentMd
      ) {
        setSaveStatus("saved");
        return;
      }

      setSaveStatus("saving");
      setErrorBanner(null);

      const result = await updateNoteAction({
        id: note.id,
        workspaceSlug,
        title: nextTitle,
        contentMd: nextContent,
      });

      if (!result.ok) {
        setSaveStatus("error");
        setErrorBanner(result.error);
        return;
      }

      latestSavedRef.current = {
        title: result.title,
        contentMd: result.contentMd,
      };
      setSaveStatus("saved");
      onNoteSaved({
        id: result.id,
        title: result.title,
        contentMd: result.contentMd,
        updatedAt: result.updatedAt,
      });
    },
    [note.id, workspaceSlug, onNoteSaved]
  );

  // Keep latest draft ref synced for unmount flush
  useEffect(() => {
    latestDraftRef.current = { title, contentMd };
  }, [title, contentMd]);

  // Flush any unsaved draft immediately when switching notes or unmounting
  useEffect(() => {
    const noteId = note.id;
    const slug = workspaceSlug;
    return () => {
      if (isDeletedRef.current) return;
      const draft = latestDraftRef.current;
      const saved = latestSavedRef.current;
      if (draft.title !== saved.title || draft.contentMd !== saved.contentMd) {
        void updateNoteAction({
          id: noteId,
          workspaceSlug: slug,
          title: draft.title,
          contentMd: draft.contentMd,
        });
      }
    };
  }, [note.id, workspaceSlug]);

  // Warn before closing/reloading browser tab if edits are not yet persisted
  useEffect(() => {
    if (saveStatus !== "unsaved" && saveStatus !== "saving") return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [saveStatus]);

  // Debounced auto-save when title or content changes
  useEffect(() => {
    if (
      title === latestSavedRef.current.title &&
      contentMd === latestSavedRef.current.contentMd
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void persistNote(title, contentMd);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [title, contentMd, persistNote]);

  const slashMatches = useMemo(() => {
    if (triggerMenu?.kind !== "slash") return [];
    const q = triggerMenu.query.toLowerCase();
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.trigger.includes(q) || cmd.label.toLowerCase().includes(q)
    );
  }, [triggerMenu]);

  const wikiMatches = useMemo(() => {
    if (triggerMenu?.kind !== "wiki") return [];
    const q = triggerMenu.query.toLowerCase();
    return workspaceNoteLinks
      .filter((n) => n.id !== note.id && n.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [triggerMenu, workspaceNoteLinks, note.id]);

  function detectInlineTrigger(value: string, cursorPos: number) {
    const beforeCursor = value.slice(0, cursorPos);

    // Detect `[[query`
    const wikiMatch = beforeCursor.match(/\[\[([^[\]\n]*)$/);
    if (wikiMatch) {
      setTriggerMenu({
        kind: "wiki",
        startIndex: cursorPos - wikiMatch[0].length,
        query: wikiMatch[1],
      });
      setMenuIndex(0);
      return;
    }

    // Detect `/cmd` at start of line or after space
    const slashMatch = beforeCursor.match(/(?:^|\n|\s)\/([a-zA-Z0-9]*)$/);
    if (slashMatch) {
      const tokenLen = slashMatch[1].length + 1; // `/` + query
      setTriggerMenu({
        kind: "slash",
        startIndex: cursorPos - tokenLen,
        query: slashMatch[1],
      });
      setMenuIndex(0);
      return;
    }

    setTriggerMenu(null);
  }

  function handleTitleChange(value: string) {
    setTitle(value);
    setSaveStatus("unsaved");
  }

  function handleContentChange(value: string, cursorPos?: number) {
    setContentMd(value);
    setSaveStatus("unsaved");
    if (cursorPos !== undefined) {
      detectInlineTrigger(value, cursorPos);
    }
  }

  function insertTriggerReplacement(replacement: string) {
    const el = textareaRef.current;
    if (!el || !triggerMenu) return;

    const cursorEnd = el.selectionStart;
    const nextValue =
      contentMd.slice(0, triggerMenu.startIndex) +
      replacement +
      contentMd.slice(cursorEnd);

    setTriggerMenu(null);
    setContentMd(nextValue);
    setSaveStatus("unsaved");

    const nextCaret = triggerMenu.startIndex + replacement.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function applyMarkdownFormat(
    prefix: string,
    suffix = "",
    placeholder = "text"
  ) {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentMd.slice(start, end) || placeholder;
    const nextValue =
      contentMd.slice(0, start) +
      prefix +
      selected +
      suffix +
      contentMd.slice(end);

    setContentMd(nextValue);
    setSaveStatus("unsaved");

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  }

  function handleEditorKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Handle Slash / Wiki inline menu navigation
    if (triggerMenu) {
      const count =
        triggerMenu.kind === "slash" ? slashMatches.length : wikiMatches.length;

      if (event.key === "Escape") {
        event.preventDefault();
        setTriggerMenu(null);
        return;
      }

      if (count > 0) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setMenuIndex((prev) => (prev + 1) % count);
          return;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setMenuIndex((prev) => (prev - 1 + count) % count);
          return;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          const safeIdx = Math.min(menuIndex, count - 1);
          if (triggerMenu.kind === "slash") {
            insertTriggerReplacement(slashMatches[safeIdx].insert);
          } else {
            insertTriggerReplacement(`[[${wikiMatches[safeIdx].title}]]`);
          }
          return;
        }
      }
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void persistNote(title, contentMd);
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      const el = event.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const nextValue =
        contentMd.slice(0, start) + "  " + contentMd.slice(end);
      setContentMd(nextValue);
      setSaveStatus("unsaved");
      requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2);
      });
    }
  }

  function handleTogglePreviewCheckbox(oneBasedLine: number) {
    const updatedMd = toggleMarkdownCheckboxAtLine(contentMd, oneBasedLine);
    if (updatedMd === contentMd) return;
    setContentMd(updatedMd);
    setSaveStatus("unsaved");
  }

  function handleMoveToProject(projectId: string | null, returnToInbox = false) {
    setProjectMenuOpen(false);
    setErrorBanner(null);

    startActionTransition(async () => {
      const result = await moveNoteToProjectAction({
        id: note.id,
        workspaceSlug,
        projectId,
        returnToInbox,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        return;
      }

      onNoteMoved({
        id: note.id,
        wasInbox: result.wasInbox,
        isInbox: result.isInbox,
        project: result.project,
      });
    });
  }

  function handleTogglePin() {
    setErrorBanner(null);
    const nextPinned = !note.isPinned;

    startActionTransition(async () => {
      const result = await togglePinNoteAction({
        id: note.id,
        workspaceSlug,
        isPinned: nextPinned,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        return;
      }

      onNotePinned(note.id, result.isPinned);
    });
  }

  function handleCreateLinkedTask(event: React.FormEvent) {
    event.preventDefault();
    const taskTitle = (newTaskTitle.trim() || title.trim()).trim();
    if (!taskTitle) return;

    setErrorBanner(null);
    startActionTransition(async () => {
      const result = await linkNoteToTaskAction({
        noteId: note.id,
        workspaceSlug,
        newTaskTitle: taskTitle,
        timeBlock: newTaskTimeBlock.trim() || undefined,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        return;
      }

      setNewTaskTitle("");
      setNewTaskTimeBlock("");
      onTaskLinked(note.id, result.task, result.createdNew);
    });
  }

  function handleLinkExistingTask(taskId: string) {
    setErrorBanner(null);
    startActionTransition(async () => {
      const result = await linkNoteToTaskAction({
        noteId: note.id,
        workspaceSlug,
        existingTaskId: taskId,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        return;
      }

      onTaskLinked(note.id, result.task, false);
    });
  }

  function handleUnlinkTask(taskId: string) {
    setErrorBanner(null);
    startActionTransition(async () => {
      const result = await unlinkTaskFromNoteAction({
        taskId,
        workspaceSlug,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        return;
      }

      onTaskUnlinked(note.id, taskId);
    });
  }

  function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setErrorBanner(null);
    startActionTransition(async () => {
      const result = await deleteNoteAction({
        id: note.id,
        workspaceSlug,
      });

      if (!result.ok) {
        setErrorBanner(result.error);
        setConfirmDelete(false);
        return;
      }

      isDeletedRef.current = true;
      onNoteDeleted(note.id, result.wasInbox);
    });
  }

  const linkedTaskIds = new Set(note.tasks.map((task) => task.id));
  const linkableTasks = availableTasks.filter(
    (task) => !linkedTaskIds.has(task.id) && !task.isDone
  );

  const previewMarkdown = useMemo(
    () => transformWikiLinksForPreview(contentMd, workspaceNoteLinks),
    [contentMd, workspaceNoteLinks]
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      {/* Top Triage & Quick Actions Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface/60 px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1 text-xs text-slate-300 hover:bg-surface-hover lg:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
          )}

          {note.isInbox ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
              <Inbox className="h-3 w-3" />
              <span>{workspaceName} Inbox</span>
            </span>
          ) : note.project ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-xs font-medium text-slate-200">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: note.project.color }}
              />
              <span className="truncate max-w-[160px]">{note.project.name}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-xs text-slate-400">
              <Archive className="h-3 w-3" />
              <span>Filed Note</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => void persistNote(title, contentMd)}
            className="hidden items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300 sm:inline-flex"
            title="Click or press Cmd/Ctrl+S to save now"
          >
            {saveStatus === "saving" && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-accent" />
                <span>Saving...</span>
              </>
            )}
            {saveStatus === "saved" && (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>Saved</span>
              </>
            )}
            {saveStatus === "unsaved" && (
              <span className="text-amber-400">Unsaved</span>
            )}
            {saveStatus === "error" && (
              <span className="text-rose-400">Retry save</span>
            )}
          </button>
        </div>

        {/* Quick Triage Actions */}
        <div className="flex items-center gap-1.5">
          {/* Move to Project Dropdown */}
          <div className="relative" ref={projectMenuRef}>
            <button
              type="button"
              disabled={isActionPending}
              onClick={() => {
                setProjectMenuOpen((prev) => !prev);
                setTaskMenuOpen(false);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-accent-border bg-accent-soft px-2.5 py-1.5 text-xs font-medium text-accent transition-colors hover:brightness-110 disabled:opacity-50"
            >
              <FolderInput className="h-3.5 w-3.5" />
              <span>Move to Project</span>
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {isProjectMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-60 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-2xl">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {workspaceName} Projects
                </p>

                {projects.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-slate-500">
                    No active projects in {workspaceName}. Create one from the
                    sidebar.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {projects.map((project) => {
                      const isCurrent = note.projectId === project.id && !note.isInbox;
                      return (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => handleMoveToProject(project.id, false)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                            isCurrent
                              ? "bg-accent-soft text-slate-100"
                              : "text-slate-300 hover:bg-surface-hover hover:text-slate-100"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: project.color }}
                            />
                            <span className="truncate">{project.name}</span>
                          </span>
                          {isCurrent && <Check className="h-3.5 w-3.5 text-accent" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="my-1.5 border-t border-border-subtle" />

                {note.isInbox ? (
                  <button
                    type="button"
                    onClick={() => handleMoveToProject(null, false)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-surface-hover hover:text-slate-100"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>Mark Triaged (No Project)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleMoveToProject(null, true)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-surface-hover hover:text-slate-100"
                  >
                    <Inbox className="h-3.5 w-3.5" />
                    <span>Move back to Inbox</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Link to Task Popover */}
          <div className="relative" ref={taskMenuRef}>
            <button
              type="button"
              disabled={isActionPending}
              onClick={() => {
                setTaskMenuOpen((prev) => !prev);
                setProjectMenuOpen(false);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-surface-hover disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5 text-accent" />
              <span className="hidden sm:inline">Link to Task</span>
              {note.tasks.length > 0 && (
                <span className="rounded-full bg-accent-soft px-1.5 text-[10px] font-semibold text-accent">
                  {note.tasks.length}
                </span>
              )}
            </button>

            {isTaskMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-80 rounded-xl border border-border-subtle bg-surface p-3 shadow-2xl space-y-3">
                <form onSubmit={handleCreateLinkedTask} className="space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Create & Link Task ({workspaceName})
                  </p>
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder={`Follow up: ${title || "Untitled Note"}`}
                    className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-accent-border focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-border-subtle bg-canvas px-2 py-1">
                      <Clock className="h-3 w-3 text-slate-500" />
                      <input
                        type="text"
                        value={newTaskTimeBlock}
                        onChange={(e) => setNewTaskTimeBlock(e.target.value)}
                        placeholder="09:00 - 10:00 (optional)"
                        className="w-full bg-transparent text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isActionPending}
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create</span>
                    </button>
                  </div>
                </form>

                {linkableTasks.length > 0 && (
                  <div className="border-t border-border-subtle pt-2.5 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Link Existing {workspaceName} Task
                    </p>
                    <div className="max-h-36 overflow-y-auto space-y-1">
                      {linkableTasks.slice(0, 6).map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => handleLinkExistingTask(task.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-300 hover:bg-surface-hover hover:text-slate-100"
                        >
                          <span className="truncate">{task.title}</span>
                          {task.timeBlock && (
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {task.timeBlock}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {note.tasks.length > 0 && (
                  <div className="border-t border-border-subtle pt-2.5 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Linked Tasks ({note.tasks.length})
                    </p>
                    <div className="space-y-1">
                      {note.tasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 text-xs"
                        >
                          <span
                            className={`truncate ${
                              task.isDone
                                ? "line-through text-slate-500"
                                : "text-slate-200"
                            }`}
                          >
                            {task.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUnlinkTask(task.id)}
                            className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-surface-hover hover:text-rose-400"
                            title="Unlink task"
                          >
                            <Unlink className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isActionPending}
            onClick={handleTogglePin}
            title={note.isPinned ? "Unpin note" : "Pin to Today Dashboard"}
            className={`rounded-lg border p-1.5 transition-colors disabled:opacity-50 ${
              note.isPinned
                ? "border-accent-border bg-accent-soft text-accent"
                : "border-border-subtle bg-canvas text-slate-400 hover:text-slate-100 hover:bg-surface-hover"
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={isActionPending}
            onClick={handleDelete}
            title="Delete note"
            className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              confirmDelete
                ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                : "border-border-subtle bg-canvas text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {confirmDelete && <span>Confirm</span>}
          </button>
        </div>
      </div>

      {/* Formatting & Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-canvas px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarButton
            icon={Heading1}
            label="Heading 1"
            onClick={() => applyMarkdownFormat("# ", "", "Heading")}
          />
          <ToolbarButton
            icon={Heading2}
            label="Heading 2"
            onClick={() => applyMarkdownFormat("## ", "", "Subheading")}
          />
          <div className="mx-1 h-4 w-px bg-border-subtle" />
          <ToolbarButton
            icon={Bold}
            label="Bold"
            onClick={() => applyMarkdownFormat("**", "**", "bold text")}
          />
          <ToolbarButton
            icon={Italic}
            label="Italic"
            onClick={() => applyMarkdownFormat("_", "_", "italic text")}
          />
          <ToolbarButton
            icon={Code}
            label="Inline Code"
            onClick={() => applyMarkdownFormat("`", "`", "code")}
          />
          <div className="mx-1 h-4 w-px bg-border-subtle" />
          <ToolbarButton
            icon={List}
            label="Bullet List"
            onClick={() => applyMarkdownFormat("- ", "", "List item")}
          />
          <ToolbarButton
            icon={ListChecks}
            label="Checklist"
            onClick={() => applyMarkdownFormat("- [ ] ", "", "Action item")}
          />
          <ToolbarButton
            icon={Quote}
            label="Blockquote"
            onClick={() => applyMarkdownFormat("> ", "", "Quote")}
          />
          <span className="ml-2 hidden text-[10px] text-slate-600 md:inline">
            Type <code className="text-slate-400">/</code> for blocks ·{" "}
            <code className="text-slate-400">[[</code> for wiki-links
          </span>
        </div>

        {/* Write / Split / Preview Mode Switcher */}
        <div
          role="group"
          aria-label="Editor view mode"
          className="flex items-center rounded-lg border border-border-subtle bg-surface p-0.5 text-[11px]"
        >
          {(
            [
              { id: "write", label: "Write", icon: PenLine },
              { id: "split", label: "Split", icon: Columns2 },
              { id: "preview", label: "Preview", icon: Eye },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = editorMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setEditorMode(item.id)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                  active
                    ? "bg-canvas text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorBanner && (
        <div className="border-b border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
          {errorBanner}
        </div>
      )}

      {/* Title & Linked Task Chips */}
      <div className="border-b border-border-subtle/60 px-6 pt-5 pb-3 space-y-2.5">
        <input
          type="text"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Untitled Note"
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-slate-100 placeholder:text-slate-600 focus:outline-none"
        />

        {note.tasks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {note.tasks.map((task) => (
              <span
                key={task.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[11px] text-slate-300"
              >
                {task.isDone ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                ) : (
                  <CheckSquare className="h-3 w-3 text-accent" />
                )}
                <span className={task.isDone ? "line-through text-slate-500" : ""}>
                  {task.title}
                </span>
                {task.timeBlock && (
                  <span className="text-[10px] text-slate-500">
                    ({task.timeBlock})
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Main Write / Split / Preview Canvas */}
      <div
        className={`relative grid flex-1 min-h-0 ${
          editorMode === "split" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {(editorMode === "write" || editorMode === "split") && (
          <div
            className={`relative flex min-h-0 flex-col ${
              editorMode === "split"
                ? "border-b border-border-subtle xl:border-b-0 xl:border-r"
                : ""
            }`}
          >
            {/* Floating Slash Command / Wiki-Link Autocomplete Palette */}
            {triggerMenu && (
              <div className="absolute top-3 left-6 z-20 w-72 rounded-xl border border-accent-border bg-surface p-1.5 shadow-2xl">
                <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {triggerMenu.kind === "slash" ? (
                    <>
                      <Slash className="h-3 w-3 text-accent" />
                      <span>Slash Commands</span>
                    </>
                  ) : (
                    <>
                      <FileText className="h-3 w-3 text-accent" />
                      <span>Link {workspaceName} Note</span>
                    </>
                  )}
                </p>

                {triggerMenu.kind === "slash" ? (
                  slashMatches.length === 0 ? (
                    <p className="px-2.5 py-2 text-xs text-slate-500">
                      No command matching &ldquo;/{triggerMenu.query}&rdquo;
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {slashMatches.map((cmd, idx) => (
                        <button
                          key={cmd.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertTriggerReplacement(cmd.insert);
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                            idx === Math.min(menuIndex, slashMatches.length - 1)
                              ? "bg-accent-soft text-slate-100"
                              : "text-slate-300 hover:bg-surface-hover"
                          }`}
                        >
                          <span className="font-medium">{cmd.label}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            /{cmd.trigger}
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : wikiMatches.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-slate-500">
                    No matching notes in {workspaceName}
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {wikiMatches.map((targetNote, idx) => (
                      <button
                        key={targetNote.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          insertTriggerReplacement(`[[${targetNote.title}]]`);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                          idx === Math.min(menuIndex, wikiMatches.length - 1)
                            ? "bg-accent-soft text-slate-100"
                            : "text-slate-300 hover:bg-surface-hover"
                        }`}
                      >
                        <span className="truncate">{targetNote.title}</span>
                        {targetNote.isInbox && (
                          <span className="shrink-0 text-[10px] text-accent">
                            Inbox
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={contentMd}
              onChange={(e) =>
                handleContentChange(e.target.value, e.target.selectionStart)
              }
              onKeyDown={handleEditorKeyDown}
              placeholder="Write in Markdown... Type / for slash commands or [[ to link notes"
              spellCheck={false}
              className="h-full min-h-[280px] w-full flex-1 resize-none bg-transparent px-6 py-4 font-mono text-sm leading-7 text-slate-200 placeholder:text-slate-600 focus:outline-none"
            />
          </div>
        )}

        {(editorMode === "preview" || editorMode === "split") && (
          <div className="min-h-[240px] overflow-y-auto px-6 py-4">
            {contentMd.trim() ? (
              <article className="kanso-markdown">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    input: ({ node, ...props }) => {
                      if (props.type === "checkbox") {
                        const line = node?.position?.start?.line;
                        return (
                          <input
                            type="checkbox"
                            checked={Boolean(props.checked)}
                            onChange={() => {
                              if (typeof line === "number") {
                                handleTogglePreviewCheckbox(line);
                              }
                            }}
                            className="cursor-pointer"
                            aria-label="Toggle checklist item"
                          />
                        );
                      }
                      return <input {...props} />;
                    },
                    a: ({ href, children }) => {
                      if (
                        href &&
                        (href.startsWith("/notes?noteId=") ||
                          href.startsWith("/inbox?noteId="))
                      ) {
                        const linkedId = new URLSearchParams(
                          href.split("?")[1]
                        ).get("noteId");
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (linkedId && onSelectLocalNote) {
                                onSelectLocalNote(linkedId);
                              }
                              router.push(href);
                            }}
                            className="inline-flex items-center rounded border border-accent-border bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent hover:brightness-110"
                          >
                            {children}
                          </button>
                        );
                      }

                      return (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {children}
                        </a>
                      );
                    },
                  }}
                >
                  {previewMarkdown}
                </ReactMarkdown>
              </article>
            ) : (
              <p className="text-sm italic text-slate-600">
                Live Markdown preview will appear here. Checkboxes are clickable
                directly in preview.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Bold;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-surface hover:text-slate-100"
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
