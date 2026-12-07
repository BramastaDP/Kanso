"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckSquare, Clock, FileText, Play, Repeat, Trash2 } from "lucide-react";
import {
  deleteTaskAction,
  toggleTaskDoneAction,
  updateTaskScheduleAction,
} from "@/app/actions/tasks";
import type { DashboardTask } from "@/components/dashboard/today-dashboard";
import { useWorkspace } from "@/components/workspace/workspace-context";

type TaskFilter = "open" | "scheduled" | "completed" | "all";

export function TasksBoard({
  initialTasks,
}: {
  initialTasks: DashboardTask[];
}) {
  const router = useRouter();
  const { activeSlug, activeWorkspace, adjustTaskCount, startFocusTimer } =
    useWorkspace();

  const [tasksState, setTasksState] = useState<{
    base: DashboardTask[];
    items: DashboardTask[];
  } | null>(null);
  const [filter, setFilter] = useState<TaskFilter>("open");
  const [editingTimeId, setEditingTimeId] = useState<string | null>(null);
  const [editingTimeValue, setEditingTimeValue] = useState("");
  const [, startTransition] = useTransition();

  const tasks =
    tasksState && tasksState.base === initialTasks
      ? tasksState.items
      : initialTasks;

  function updateTasks(updater: (current: DashboardTask[]) => DashboardTask[]) {
    setTasksState((prev) => {
      const current =
        prev && prev.base === initialTasks ? prev.items : initialTasks;
      return { base: initialTasks, items: updater(current) };
    });
  }

  const filtered = useMemo(() => {
    return tasks.filter((task) => {
      if (filter === "open") return !task.isDone;
      if (filter === "scheduled") return !task.isDone && Boolean(task.timeBlock);
      if (filter === "completed") return task.isDone;
      return true;
    });
  }, [tasks, filter]);

  function handleToggle(task: DashboardTask) {
    const nextDone = !task.isDone;
    updateTasks((prev) =>
      prev.map((item) =>
        item.id === task.id ? { ...item, isDone: nextDone } : item
      )
    );
    adjustTaskCount(activeSlug, nextDone ? -1 : 1);

    startTransition(async () => {
      await toggleTaskDoneAction({
        id: task.id,
        workspaceSlug: activeSlug,
        isDone: nextDone,
      });
      router.refresh();
    });
  }

  function handleSaveTime(taskId: string) {
    const nextBlock = editingTimeValue.trim() || null;
    setEditingTimeId(null);
    updateTasks((prev) =>
      prev.map((item) =>
        item.id === taskId ? { ...item, timeBlock: nextBlock } : item
      )
    );

    startTransition(async () => {
      await updateTaskScheduleAction({
        id: taskId,
        workspaceSlug: activeSlug,
        timeBlock: nextBlock,
      });
      router.refresh();
    });
  }

  function handleCycleRecurrence(task: DashboardTask) {
    const order: ("none" | "daily" | "weekly")[] = ["none", "daily", "weekly"];
    const next = order[(order.indexOf(task.recurrence) + 1) % order.length];
    updateTasks((prev) =>
      prev.map((item) =>
        item.id === task.id ? { ...item, recurrence: next } : item
      )
    );
    startTransition(async () => {
      await updateTaskScheduleAction({
        id: task.id,
        workspaceSlug: activeSlug,
        recurrence: next,
      });
      router.refresh();
    });
  }

  function handleDelete(task: DashboardTask) {
    updateTasks((prev) => prev.filter((item) => item.id !== task.id));
    if (!task.isDone) {
      adjustTaskCount(activeSlug, -1);
    }

    startTransition(async () => {
      await deleteTaskAction({ id: task.id, workspaceSlug: activeSlug });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div className="flex items-center gap-2.5">
          <CheckSquare className="h-5 w-5 text-accent" />
          <h1 className="text-xl font-semibold text-slate-100">
            {activeWorkspace.name} Tasks
          </h1>
          <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-xs tabular-nums text-slate-400">
            {filtered.length}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border-subtle bg-surface p-0.5 text-xs">
          {(
            [
              { id: "open", label: "Open" },
              { id: "scheduled", label: "Time-Blocked" },
              { id: "completed", label: "Done" },
              { id: "all", label: "All" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                filter === tab.id
                  ? "bg-accent-soft text-accent"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border-subtle bg-surface p-8 text-center text-sm text-slate-400">
          No matching tasks in {activeWorkspace.name}. Use the Quick Capture bar
          above in Task mode to add one.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface divide-y divide-border-subtle/70">
          {filtered.map((task) => {
            const noteHref = task.note
              ? task.note.isInbox
                ? `/inbox?noteId=${task.note.id}`
                : `/notes?noteId=${task.note.id}`
              : null;

            return (
              <div
                key={task.id}
                className="group flex items-start gap-3 px-4 py-3 hover:bg-surface-hover/50"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={task.isDone}
                  onClick={() => handleToggle(task)}
                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    task.isDone
                      ? "border-accent bg-accent text-white"
                      : "border-slate-600 bg-canvas hover:border-accent"
                  }`}
                >
                  {task.isDone && <Check className="h-3 w-3 stroke-[3]" />}
                </button>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-sm ${
                        task.isDone
                          ? "line-through text-slate-500"
                          : "text-slate-100"
                      }`}
                    >
                      {task.title}
                    </p>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {!task.isDone && (
                        <button
                          type="button"
                          onClick={() => startFocusTimer(task)}
                          aria-label="Start Focus Timer"
                          title="Start Focus Timer"
                          className="rounded p-1 text-slate-500 opacity-0 transition-opacity hover:bg-canvas hover:text-accent group-hover:opacity-100 focus:opacity-100"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(task)}
                        aria-label="Delete task"
                        className="rounded p-1 text-slate-600 opacity-0 transition-opacity hover:bg-canvas hover:text-rose-400 group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {editingTimeId === task.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveTime(task.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-accent-border bg-canvas px-2 py-0.5"
                      >
                        <Clock className="h-3 w-3 text-accent" />
                        <input
                          type="text"
                          value={editingTimeValue}
                          onChange={(e) => setEditingTimeValue(e.target.value)}
                          onBlur={() => handleSaveTime(task.id)}
                          autoFocus
                          placeholder="09:00 - 10:30"
                          className="w-24 bg-transparent text-[11px] text-slate-100 focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTimeId(task.id);
                          setEditingTimeValue(task.timeBlock ?? "");
                        }}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 ${
                          task.timeBlock
                            ? "border-accent-border bg-accent-soft font-mono text-accent"
                            : "border-transparent text-slate-500 hover:border-border-subtle hover:bg-canvas hover:text-slate-300"
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        <span>{task.timeBlock ?? "+ Time block"}</span>
                      </button>
                    )}

                    {!task.isDone && (
                      <button
                        type="button"
                        onClick={() => handleCycleRecurrence(task)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 capitalize ${
                          task.recurrence !== "none"
                            ? "border-accent-border bg-accent-soft text-accent"
                            : "border-transparent text-slate-500 hover:border-border-subtle hover:bg-canvas hover:text-slate-300"
                        }`}
                      >
                        <Repeat className="h-3 w-3" />
                        <span>
                          {task.recurrence === "none" ? "Repeat" : task.recurrence}
                        </span>
                      </button>
                    )}

                    {task.project && (
                      <Link
                        href={`/projects/${task.project.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-slate-300"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: task.project.color }}
                        />
                        {task.project.name}
                      </Link>
                    )}

                    {task.note && noteHref && (
                      <Link
                        href={noteHref}
                        className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-slate-300 hover:border-accent-border hover:text-accent"
                      >
                        <FileText className="h-3 w-3 text-accent" />
                        <span>{task.note.title}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
