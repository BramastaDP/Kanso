"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  FileText,
  FolderKanban,
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { createNoteAction } from "@/app/actions/notes";
import {
  createProjectTaskAction,
  deleteProjectAction,
  toggleProjectArchiveAction,
  updateProjectAction,
} from "@/app/actions/projects";
import { deleteTaskAction, toggleTaskDoneAction } from "@/app/actions/tasks";
import { useWorkspace } from "@/components/workspace/workspace-context";

const COLOR_SWATCHES = [
  "#3B82F6",
  "#60A5FA",
  "#10B981",
  "#34D399",
  "#8B5CF6",
  "#F59E0B",
  "#F43F5E",
  "#64748B",
];

export interface ProjectDetailData {
  id: string;
  name: string;
  color: string;
  status: "active" | "archived";
  tasks: {
    id: string;
    title: string;
    isDone: boolean;
    timeBlock: string | null;
  }[];
  notes: {
    id: string;
    title: string;
    isPinned: boolean;
    updatedAt: string;
  }[];
}

export function ProjectDetailView({
  initialProject,
}: {
  initialProject: ProjectDetailData;
}) {
  const router = useRouter();
  const { activeSlug, adjustTaskCount } = useWorkspace();

  const [projectState, setProjectState] = useState<{
    base: ProjectDetailData;
    data: ProjectDetailData;
  } | null>(null);

  const project =
    projectState && projectState.base === initialProject
      ? projectState.data
      : initialProject;

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(initialProject.name);
  const [editColor, setEditColor] = useState(initialProject.color);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskTime, setNewTaskTime] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  function updateProject(updater: (current: ProjectDetailData) => ProjectDetailData) {
    setProjectState((prev) => {
      const current =
        prev && prev.base === initialProject ? prev.data : initialProject;
      return { base: initialProject, data: updater(current) };
    });
  }

  function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return;
    setErrorMsg(null);

    startTransition(async () => {
      const result = await updateProjectAction({
        id: project.id,
        workspaceSlug: activeSlug,
        name: trimmed,
        color: editColor,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }

      updateProject((prev) => ({
        ...prev,
        name: result.project.name,
        color: result.project.color,
      }));
      setIsEditing(false);
      router.refresh();
    });
  }

  function handleToggleArchive() {
    const nextStatus = project.status === "active" ? "archived" : "active";
    setErrorMsg(null);

    startTransition(async () => {
      const result = await toggleProjectArchiveAction({
        id: project.id,
        workspaceSlug: activeSlug,
        status: nextStatus,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }

      updateProject((prev) => ({ ...prev, status: result.status }));
      router.refresh();
    });
  }

  function handleDeleteProject() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setErrorMsg(null);
    startTransition(async () => {
      const result = await deleteProjectAction({
        id: project.id,
        workspaceSlug: activeSlug,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        setConfirmDelete(false);
        return;
      }

      router.push("/");
      router.refresh();
    });
  }

  function handleAddTask(event: React.FormEvent) {
    event.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    setErrorMsg(null);

    startTransition(async () => {
      const result = await createProjectTaskAction({
        projectId: project.id,
        workspaceSlug: activeSlug,
        title,
        timeBlock: newTaskTime.trim() || undefined,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }

      updateProject((prev) => ({
        ...prev,
        tasks: [result.task, ...prev.tasks],
      }));
      adjustTaskCount(activeSlug, 1);
      setNewTaskTitle("");
      setNewTaskTime("");
      router.refresh();
    });
  }

  function handleToggleTask(taskId: string, currentDone: boolean) {
    const nextDone = !currentDone;
    updateProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) =>
        task.id === taskId ? { ...task, isDone: nextDone } : task
      ),
    }));
    adjustTaskCount(activeSlug, nextDone ? -1 : 1);

    startTransition(async () => {
      await toggleTaskDoneAction({
        id: taskId,
        workspaceSlug: activeSlug,
        isDone: nextDone,
      });
      router.refresh();
    });
  }

  function handleDeleteTask(taskId: string, isDone: boolean) {
    updateProject((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
    if (!isDone) {
      adjustTaskCount(activeSlug, -1);
    }

    startTransition(async () => {
      await deleteTaskAction({ id: taskId, workspaceSlug: activeSlug });
      router.refresh();
    });
  }

  function handleCreateProjectNote() {
    setErrorMsg(null);
    startTransition(async () => {
      const result = await createNoteAction({
        workspaceSlug: activeSlug,
        projectId: project.id,
        isInbox: false,
        title: `${project.name} Note`,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }

      router.push(`/notes?noteId=${result.note.id}`);
    });
  }

  return (
    <div className="space-y-6">
      {/* Header / Inline Edit Bar */}
      <div className="border-b border-border-subtle pb-4 space-y-3">
        {isEditing ? (
          <form
            onSubmit={handleSaveEdit}
            className="rounded-xl border border-accent-border bg-surface p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: editColor }}
              />
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                autoFocus
                className="flex-1 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-sm font-medium text-slate-100 focus:border-accent-border focus:outline-none"
              />
              <button
                type="submit"
                disabled={isPending || !editName.trim()}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setEditName(project.name);
                  setEditColor(project.color);
                }}
                className="rounded-lg border border-border-subtle bg-canvas p-1.5 text-slate-400 hover:text-slate-100"
                aria-label="Cancel edit"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-400">Accent Color:</span>
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setEditColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform ${
                    editColor === hex
                      ? "scale-110 ring-2 ring-white/70 ring-offset-2 ring-offset-surface"
                      : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {editColor === hex && (
                    <Check className="h-3.5 w-3.5 text-white stroke-[3]" />
                  )}
                </button>
              ))}
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: project.color }}
              />
              <FolderKanban className="h-5 w-5 shrink-0 text-accent" />
              <h1 className="truncate text-xl font-semibold text-slate-100">
                {project.name}
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                  project.status === "archived"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-border-subtle bg-surface text-slate-400"
                }`}
              >
                {project.status}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setEditName(project.name);
                  setEditColor(project.color);
                  setIsEditing(true);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-accent-border hover:text-accent"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={handleToggleArchive}
                className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-300"
              >
                {project.status === "active" ? (
                  <>
                    <Archive className="h-3.5 w-3.5" />
                    <span>Archive</span>
                  </>
                ) : (
                  <>
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    <span>Restore</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={handleDeleteProject}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  confirmDelete
                    ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                    : "border-border-subtle bg-surface text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                }`}
                title="Delete project (notes & tasks are preserved)"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {confirmDelete && <span>Confirm</span>}
              </button>
            </div>
          </div>
        )}

        {project.status === "archived" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>
              This project is archived and hidden from your default active sidebar
              list.
            </span>
            <button
              type="button"
              onClick={handleToggleArchive}
              className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
            >
              Restore to Active
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}
      </div>

      {/* 2-Column Project Tasks & Project Notes */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Tasks Column */}
        <section className="rounded-xl border border-border-subtle bg-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Project Tasks ({project.tasks.length})
            </h2>
          </div>

          <div className="divide-y divide-border-subtle/70">
            {project.tasks.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                No tasks in this project yet.
              </p>
            ) : (
              project.tasks.map((task) => (
                <div
                  key={task.id}
                  className="group flex items-center justify-between gap-2.5 px-4 py-2.5 hover:bg-surface-hover/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={task.isDone}
                      onClick={() => handleToggleTask(task.id, task.isDone)}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        task.isDone
                          ? "border-accent bg-accent text-white"
                          : "border-slate-600 bg-canvas hover:border-accent"
                      }`}
                    >
                      {task.isDone && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>
                    <span
                      className={`truncate text-sm ${
                        task.isDone
                          ? "line-through text-slate-500"
                          : "text-slate-100"
                      }`}
                    >
                      {task.title}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {task.timeBlock && (
                      <span className="inline-flex items-center gap-1 rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-accent">
                        <Clock className="h-2.5 w-2.5" />
                        {task.timeBlock}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task.id, task.isDone)}
                      aria-label="Delete task"
                      className="rounded p-1 text-slate-600 opacity-0 transition-opacity hover:bg-canvas hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddTask}
            className="flex flex-wrap items-center gap-2 border-t border-border-subtle bg-canvas/40 px-4 py-2.5 sm:flex-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task to this project..."
              disabled={isPending}
              className="min-w-[120px] flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <input
              type="text"
              value={newTaskTime}
              onChange={(e) => setNewTaskTime(e.target.value)}
              placeholder="09:00 - 10:00"
              disabled={isPending}
              className="w-24 rounded border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isPending || !newTaskTitle.trim()}
              className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40"
            >
              Add
            </button>
          </form>
        </section>

        {/* Notes Column */}
        <section className="rounded-xl border border-border-subtle bg-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Project Notes ({project.notes.length})
            </h2>
            <button
              type="button"
              disabled={isPending}
              onClick={handleCreateProjectNote}
              className="flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-accent-border hover:text-accent"
            >
              <Plus className="h-3 w-3" />
              <span>New Note</span>
            </button>
          </div>

          {project.notes.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-500">
              No notes filed under this project yet.
            </p>
          ) : (
            <div className="divide-y divide-border-subtle/70">
              {project.notes.map((note) => (
                <Link
                  key={note.id}
                  href={`/notes?noteId=${note.id}`}
                  className="flex items-center justify-between gap-2 px-4 py-3 text-sm text-slate-200 transition-colors hover:bg-surface-hover/60 hover:text-accent"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate">{note.title}</span>
                  </span>
                  {note.isPinned && (
                    <Pin className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
