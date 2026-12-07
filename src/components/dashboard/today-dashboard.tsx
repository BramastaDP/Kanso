"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  GripVertical,
  Inbox,
  Pin,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteTaskAction,
  toggleTaskDoneAction,
  updateTaskScheduleAction,
} from "@/app/actions/tasks";
import { quickCaptureAction } from "@/app/actions/workspace";
import { useWorkspace } from "@/components/workspace/workspace-context";
import {
  classifyDueDate,
  formatRelativeTime,
  localOffsetDateIso,
} from "@/lib/date-helpers";

export interface DashboardTask {
  id: string;
  title: string;
  dueDate: string | null;
  timeBlock: string | null;
  recurrence: "none" | "daily" | "weekly";
  isDone: boolean;
  project: { id: string; name: string; color: string } | null;
  note: { id: string; title: string; isInbox: boolean } | null;
}

export interface DashboardNote {
  id: string;
  title: string;
  contentMd: string;
  isInbox: boolean;
  isPinned: boolean;
  updatedAt: string;
  project: { id: string; name: string; color: string } | null;
  taskCount: number;
}

interface TodayDashboardProps {
  initialTasks: DashboardTask[];
  initialNotes: DashboardNote[];
  dbConnected: boolean;
}

const DEFAULT_TIME_SLOTS = [
  "07:00 - 08:30",
  "09:00 - 10:30",
  "11:00 - 12:30",
  "13:30 - 15:00",
  "15:30 - 17:00",
  "19:00 - 20:30",
  "21:00 - 22:00",
];

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
}

function stripMarkdown(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[-*]\s+\[[ xX]\]\s+/g, "")
    .replace(/[`*_>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTimeBlockStartMinutes(timeBlock: string | null): number {
  if (!timeBlock) return Number.MAX_SAFE_INTEGER;
  const match = timeBlock.match(/(\d{1,2}):(\d{2})/);
  if (!match) return Number.MAX_SAFE_INTEGER - 1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function TodayDashboard({
  initialTasks,
  initialNotes,
  dbConnected,
}: TodayDashboardProps) {
  const router = useRouter();
  const isHydrated = useIsHydrated();
  const {
    activeSlug,
    activeWorkspace,
    adjustTaskCount,
    focusQuickCapture,
    startFocusTimer,
  } = useWorkspace();

  const [tasksState, setTasksState] = useState<{
    base: DashboardTask[];
    items: DashboardTask[];
  } | null>(null);

  const tasks =
    tasksState && tasksState.base === initialTasks
      ? tasksState.items
      : initialTasks;

  const [showUpcoming, setShowUpcoming] = useState(true);
  const [showCompleted, setShowCompleted] = useState(true);
  const [showAllSlots, setShowAllSlots] = useState(true);
  const [openPopover, setOpenPopover] = useState<{
    taskId: string;
    kind: "date" | "slot";
  } | null>(null);
  const [customSlotInput, setCustomSlotInput] = useState("");
  const [inlineTaskTitle, setInlineTaskTitle] = useState("");
  const [inlineTimeBlock, setInlineTimeBlock] = useState("");
  const [inlineRecurrence, setInlineRecurrence] = useState<
    "none" | "daily" | "weekly"
  >("none");

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | "unscheduled" | null>(
    null
  );

  const [isMutating, startMutation] = useTransition();

  // Close date/time-slot popovers cleanly on outside click or Escape
  useEffect(() => {
    if (!openPopover) return;

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-task-popover]")) return;
      setOpenPopover(null);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPopover(null);
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPopover]);

  function updateTasks(updater: (current: DashboardTask[]) => DashboardTask[]) {
    setTasksState((prev) => {
      const current =
        prev && prev.base === initialTasks ? prev.items : initialTasks;
      return { base: initialTasks, items: updater(current) };
    });
  }

  const {
    scheduledToday,
    unscheduledToday,
    upcomingTasks,
    completedTasks,
    timelineSlots,
  } = useMemo(() => {
    const scheduled: DashboardTask[] = [];
    const unscheduled: DashboardTask[] = [];
    const upcoming: DashboardTask[] = [];
    const done: DashboardTask[] = [];
    const now = new Date();

    for (const task of tasks) {
      if (task.isDone) {
        done.push(task);
        continue;
      }

      const dueInfo = classifyDueDate(task.dueDate, false, now);
      if (dueInfo.bucket === "upcoming") {
        upcoming.push(task);
      } else if (task.timeBlock) {
        scheduled.push(task);
      } else {
        unscheduled.push(task);
      }
    }

    scheduled.sort(
      (a, b) =>
        parseTimeBlockStartMinutes(a.timeBlock) -
        parseTimeBlockStartMinutes(b.timeBlock)
    );

    const slotSet = new Set<string>(DEFAULT_TIME_SLOTS);
    for (const task of scheduled) {
      if (task.timeBlock) slotSet.add(task.timeBlock);
    }

    const sortedSlots = Array.from(slotSet).sort(
      (a, b) => parseTimeBlockStartMinutes(a) - parseTimeBlockStartMinutes(b)
    );

    const slotsWithTasks = sortedSlots.map((slot) => ({
      slot,
      tasks: scheduled.filter((t) => t.timeBlock === slot),
    }));

    return {
      scheduledToday: scheduled,
      unscheduledToday: unscheduled,
      upcomingTasks: upcoming,
      completedTasks: done,
      timelineSlots: slotsWithTasks,
    };
  }, [tasks]);

  const pinnedNotes = useMemo(
    () => initialNotes.filter((note) => note.isPinned),
    [initialNotes]
  );
  const recentNotes = useMemo(
    () => initialNotes.filter((note) => !note.isPinned).slice(0, 5),
    [initialNotes]
  );

  const todayTotalCount =
    scheduledToday.length + unscheduledToday.length + completedTasks.length;
  const completedCount = completedTasks.length;
  const progressPct =
    todayTotalCount > 0
      ? Math.round((completedCount / todayTotalCount) * 100)
      : 0;

  function assignTaskTimeBlock(taskId: string, nextBlock: string | null) {
    setOpenPopover(null);
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing) return;
    if ((existing.timeBlock ?? null) === nextBlock) return;

    updateTasks((prev) =>
      prev.map((item) =>
        item.id === taskId ? { ...item, timeBlock: nextBlock } : item
      )
    );

    startMutation(async () => {
      await updateTaskScheduleAction({
        id: taskId,
        workspaceSlug: activeSlug,
        timeBlock: nextBlock,
      });
      router.refresh();
    });
  }

  function handleSetDueDate(taskId: string, nextDueIso: string | null) {
    setOpenPopover(null);
    updateTasks((prev) =>
      prev.map((item) =>
        item.id === taskId ? { ...item, dueDate: nextDueIso } : item
      )
    );

    startMutation(async () => {
      await updateTaskScheduleAction({
        id: taskId,
        workspaceSlug: activeSlug,
        dueDate: nextDueIso,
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

    startMutation(async () => {
      await updateTaskScheduleAction({
        id: task.id,
        workspaceSlug: activeSlug,
        recurrence: next,
      });
      router.refresh();
    });
  }

  function handleToggleDone(task: DashboardTask) {
    const nextDone = !task.isDone;
    updateTasks((prev) =>
      prev.map((item) =>
        item.id === task.id ? { ...item, isDone: nextDone } : item
      )
    );
    adjustTaskCount(activeSlug, nextDone ? -1 : 1);

    startMutation(async () => {
      const result = await toggleTaskDoneAction({
        id: task.id,
        workspaceSlug: activeSlug,
        isDone: nextDone,
      });
      if (!result.ok) {
        updateTasks((prev) =>
          prev.map((item) =>
            item.id === task.id ? { ...item, isDone: task.isDone } : item
          )
        );
        adjustTaskCount(activeSlug, nextDone ? 1 : -1);
        return;
      }
      if (result.spawnedTaskId) {
        adjustTaskCount(activeSlug, 1);
      }
      router.refresh();
    });
  }

  function handleDeleteTask(task: DashboardTask) {
    updateTasks((prev) => prev.filter((item) => item.id !== task.id));
    if (!task.isDone) {
      adjustTaskCount(activeSlug, -1);
    }

    startMutation(async () => {
      await deleteTaskAction({
        id: task.id,
        workspaceSlug: activeSlug,
      });
      router.refresh();
    });
  }

  function handleInlineAddTask(event: React.FormEvent) {
    event.preventDefault();
    const title = inlineTaskTitle.trim();
    if (!title || isMutating) return;

    startMutation(async () => {
      const result = await quickCaptureAction({
        type: "task",
        workspaceSlug: activeSlug,
        title,
        timeBlock: inlineTimeBlock.trim() || undefined,
        dueDate: localOffsetDateIso(0),
        recurrence: inlineRecurrence,
        dueToday: true,
      });

      if (!result.ok) return;

      setInlineTaskTitle("");
      setInlineTimeBlock("");
      setInlineRecurrence("none");
      adjustTaskCount(activeSlug, 1);
      router.refresh();
    });
  }

  function handleDragStart(event: React.DragEvent, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
    setDraggingTaskId(taskId);
  }

  function handleDragEnd() {
    setDraggingTaskId(null);
    setDropTarget(null);
  }

  function handleDropOnSlot(event: React.DragEvent, slot: string) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain") || draggingTaskId;
    setDraggingTaskId(null);
    setDropTarget(null);
    if (!taskId) return;
    assignTaskTimeBlock(taskId, slot);
  }

  function handleDropOnUnscheduled(event: React.DragEvent) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain") || draggingTaskId;
    setDraggingTaskId(null);
    setDropTarget(null);
    if (!taskId) return;
    assignTaskTimeBlock(taskId, null);
  }

  const visibleSlots = timelineSlots.filter(
    (entry) => showAllSlots || Boolean(draggingTaskId) || entry.tasks.length > 0
  );

  // Hydration-safe local date label (renders exact local browser date after hydration)
  const formattedToday = isHydrated
    ? new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date())
    : "";

  return (
    <div className="space-y-6">
      {/* Mobile-first Quick Capture Priority Prompt */}
      <button
        type="button"
        onClick={focusQuickCapture}
        className="flex w-full items-center justify-between rounded-xl border border-accent-border bg-accent-soft px-4 py-3 text-left lg:hidden"
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-4 w-4 text-accent" />
          <div>
            <p className="text-xs font-semibold text-slate-100">
              Instant Quick Capture ({activeWorkspace.name})
            </p>
            <p className="text-[11px] text-slate-400">
              Tap to capture a note or task without losing focus
            </p>
          </div>
        </div>
        <ArrowRight className="h-4 w-4 text-accent" />
      </button>

      {/* Dashboard Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-accent">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeWorkspace.themeColor }}
            />
            <span>{activeWorkspace.name} Workspace</span>
            {formattedToday && (
              <>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">{formattedToday}</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-100">
            Today
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeWorkspace.inboxCount > 0 && (
            <Link
              href="/inbox"
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-border bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent transition-colors hover:brightness-110"
            >
              <Inbox className="h-3.5 w-3.5" />
              <span>{activeWorkspace.inboxCount} to triage in Inbox</span>
            </Link>
          )}

          <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs text-slate-300">
            <span className="tabular-nums font-medium text-slate-100">
              {completedCount}/{todayTotalCount}
            </span>
            <span className="text-slate-500">done</span>
            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-canvas">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {!dbConnected && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
          PostgreSQL is not configured yet. Copy{" "}
          <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">
            .env.example
          </code>{" "}
          to{" "}
          <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">
            .env
          </code>{" "}
          and run{" "}
          <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">
            npm run db:push && npm run db:seed
          </code>
          .
        </div>
      )}

      {/* 2-Column Asymmetric Layout: Left ~60% (7/12) | Right ~40% (5/12) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (60%): Time-Blocked Schedule, Priority Tasks, Upcoming, Completed */}
        <section className="space-y-5 lg:col-span-7">
          {/* Time-Blocked Schedule Card */}
          <div className="rounded-xl border border-border-subtle bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Time-Blocked Schedule
                </h2>
                <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-400">
                  {scheduledToday.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllSlots((prev) => !prev)}
                  className="rounded-md border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-slate-400 transition-colors hover:border-accent-border hover:text-slate-200"
                >
                  {showAllSlots ? "Compact view" : "Show all slots"}
                </button>
                <Link
                  href="/tasks"
                  className="text-xs text-slate-400 hover:text-accent transition-colors"
                >
                  All tasks →
                </Link>
              </div>
            </div>

            <div className="p-3 space-y-2">
              {visibleSlots.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500">
                  Drag any priority task here or tap{" "}
                  <span className="text-slate-300">+ Time</span> to schedule.
                </p>
              ) : (
                visibleSlots.map(({ slot, tasks: slotTasks }) => {
                  const isOver = dropTarget === slot;
                  return (
                    <div
                      key={slot}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dropTarget !== slot) setDropTarget(slot);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDropTarget((cur) => (cur === slot ? null : cur));
                        }
                      }}
                      onDrop={(e) => handleDropOnSlot(e, slot)}
                      className={`rounded-xl border transition-all ${
                        isOver
                          ? "border-accent bg-accent-soft/80 ring-1 ring-accent/40"
                          : slotTasks.length > 0
                          ? "border-border-subtle bg-canvas/70"
                          : draggingTaskId
                          ? "border-dashed border-accent-border/70 bg-canvas/40"
                          : "border-dashed border-border-subtle/70 bg-canvas/25"
                      }`}
                    >
                      <div className="flex items-center justify-between px-3 py-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium ${
                            slotTasks.length > 0 || isOver
                              ? "text-accent"
                              : "text-slate-500"
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {slot}
                        </span>

                        {slotTasks.length === 0 && (
                          <span
                            className={`text-[11px] ${
                              isOver
                                ? "font-medium text-accent"
                                : "text-slate-600"
                            }`}
                          >
                            {isOver
                              ? "Drop task to schedule here"
                              : "Drop a task here"}
                          </span>
                        )}
                      </div>

                      {slotTasks.length > 0 && (
                        <div className="divide-y divide-border-subtle/60 border-t border-border-subtle/60">
                          {slotTasks.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              isHydrated={isHydrated}
                              draggable
                              isDragging={draggingTaskId === task.id}
                              onDragStart={(e) => handleDragStart(e, task.id)}
                              onDragEnd={handleDragEnd}
                              isSlotMenuOpen={
                                openPopover?.taskId === task.id &&
                                openPopover.kind === "slot"
                              }
                              customSlotInput={customSlotInput}
                              onToggleSlotMenu={() => {
                                setCustomSlotInput(task.timeBlock ?? "");
                                setOpenPopover((cur) =>
                                  cur?.taskId === task.id && cur.kind === "slot"
                                    ? null
                                    : { taskId: task.id, kind: "slot" }
                                );
                              }}
                              onChangeCustomSlot={setCustomSlotInput}
                              onSelectSlot={(nextSlot) =>
                                assignTaskTimeBlock(task.id, nextSlot)
                              }
                              isDateMenuOpen={
                                openPopover?.taskId === task.id &&
                                openPopover.kind === "date"
                              }
                              onToggleDateMenu={() =>
                                setOpenPopover((cur) =>
                                  cur?.taskId === task.id && cur.kind === "date"
                                    ? null
                                    : { taskId: task.id, kind: "date" }
                                )
                              }
                              onSetDueDate={(iso) => handleSetDueDate(task.id, iso)}
                              onCycleRecurrence={() => handleCycleRecurrence(task)}
                              onStartFocus={() => startFocusTimer(task)}
                              onToggle={() => handleToggleDone(task)}
                              onDelete={() => handleDeleteTask(task)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Priority / Unscheduled Today Tasks Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dropTarget !== "unscheduled") setDropTarget("unscheduled");
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDropTarget((cur) => (cur === "unscheduled" ? null : cur));
              }
            }}
            onDrop={handleDropOnUnscheduled}
            className={`rounded-xl border bg-surface transition-all ${
              dropTarget === "unscheduled"
                ? "border-accent ring-1 ring-accent/40"
                : "border-border-subtle"
            }`}
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Priority Tasks
                </h2>
                <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-400">
                  {unscheduledToday.length}
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                {dropTarget === "unscheduled"
                  ? "Drop here to unschedule"
                  : "Drag or tap + Time to schedule"}
              </span>
            </div>

            {unscheduledToday.length > 0 && (
              <div className="divide-y divide-border-subtle/70">
                {unscheduledToday.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    isHydrated={isHydrated}
                    draggable
                    isDragging={draggingTaskId === task.id}
                    onDragStart={(e) => handleDragStart(e, task.id)}
                    onDragEnd={handleDragEnd}
                    isSlotMenuOpen={
                      openPopover?.taskId === task.id &&
                      openPopover.kind === "slot"
                    }
                    customSlotInput={customSlotInput}
                    onToggleSlotMenu={() => {
                      setCustomSlotInput(task.timeBlock ?? "");
                      setOpenPopover((cur) =>
                        cur?.taskId === task.id && cur.kind === "slot"
                          ? null
                          : { taskId: task.id, kind: "slot" }
                      );
                    }}
                    onChangeCustomSlot={setCustomSlotInput}
                    onSelectSlot={(nextSlot) =>
                      assignTaskTimeBlock(task.id, nextSlot)
                    }
                    isDateMenuOpen={
                      openPopover?.taskId === task.id &&
                      openPopover.kind === "date"
                    }
                    onToggleDateMenu={() =>
                      setOpenPopover((cur) =>
                        cur?.taskId === task.id && cur.kind === "date"
                          ? null
                          : { taskId: task.id, kind: "date" }
                      )
                    }
                    onSetDueDate={(iso) => handleSetDueDate(task.id, iso)}
                    onCycleRecurrence={() => handleCycleRecurrence(task)}
                    onStartFocus={() => startFocusTimer(task)}
                    onToggle={() => handleToggleDone(task)}
                    onDelete={() => handleDeleteTask(task)}
                  />
                ))}
              </div>
            )}

            {/* Inline Quick Add Task */}
            <form
              onSubmit={handleInlineAddTask}
              className="flex flex-wrap items-center gap-2 border-t border-border-subtle/70 bg-canvas/40 px-4 py-2.5 sm:flex-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0 text-slate-500" />
              <input
                type="text"
                value={inlineTaskTitle}
                onChange={(e) => setInlineTaskTitle(e.target.value)}
                placeholder={`Add a ${activeWorkspace.name} priority task...`}
                disabled={isMutating}
                className="min-w-[140px] flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <div className="flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1">
                <Clock className="h-3 w-3 text-slate-500" />
                <input
                  type="text"
                  value={inlineTimeBlock}
                  onChange={(e) => setInlineTimeBlock(e.target.value)}
                  placeholder="09:00 - 10:30"
                  disabled={isMutating}
                  className="w-24 bg-transparent text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setInlineRecurrence((cur) =>
                    cur === "none" ? "daily" : cur === "daily" ? "weekly" : "none"
                  )
                }
                title="Cycle recurrence (none / daily / weekly)"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] capitalize ${
                  inlineRecurrence !== "none"
                    ? "border-accent-border bg-accent-soft text-accent"
                    : "border-border-subtle bg-canvas text-slate-500 hover:text-slate-300"
                }`}
              >
                <Repeat className="h-3 w-3" />
                <span>{inlineRecurrence === "none" ? "Once" : inlineRecurrence}</span>
              </button>
              <button
                type="submit"
                disabled={isMutating || !inlineTaskTitle.trim()}
                className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white hover:brightness-110 disabled:opacity-40"
              >
                Add
              </button>
            </form>
          </div>

          {/* Upcoming Tasks (Tomorrow / Future — keeps Today laser-focused) */}
          {upcomingTasks.length > 0 && (
            <div className="rounded-xl border border-border-subtle bg-surface/80">
              <button
                type="button"
                onClick={() => setShowUpcoming((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-slate-100"
              >
                <span className="flex items-center gap-1.5">
                  {showUpcoming ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                  <span>Upcoming ({upcomingTasks.length})</span>
                </span>
                <span className="text-[11px] text-slate-500">
                  Tomorrow & later
                </span>
              </button>

              {showUpcoming && (
                <div className="divide-y divide-border-subtle/60 border-t border-border-subtle/70">
                  {upcomingTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      isHydrated={isHydrated}
                      draggable={false}
                      isDragging={false}
                      isSlotMenuOpen={
                        openPopover?.taskId === task.id &&
                        openPopover.kind === "slot"
                      }
                      customSlotInput={customSlotInput}
                      onToggleSlotMenu={() => {
                        setCustomSlotInput(task.timeBlock ?? "");
                        setOpenPopover((cur) =>
                          cur?.taskId === task.id && cur.kind === "slot"
                            ? null
                            : { taskId: task.id, kind: "slot" }
                        );
                      }}
                      onChangeCustomSlot={setCustomSlotInput}
                      onSelectSlot={(nextSlot) =>
                        assignTaskTimeBlock(task.id, nextSlot)
                      }
                      isDateMenuOpen={
                        openPopover?.taskId === task.id &&
                        openPopover.kind === "date"
                      }
                      onToggleDateMenu={() =>
                        setOpenPopover((cur) =>
                          cur?.taskId === task.id && cur.kind === "date"
                            ? null
                            : { taskId: task.id, kind: "date" }
                        )
                      }
                      onSetDueDate={(iso) => handleSetDueDate(task.id, iso)}
                      onCycleRecurrence={() => handleCycleRecurrence(task)}
                      onStartFocus={() => startFocusTimer(task)}
                      onToggle={() => handleToggleDone(task)}
                      onDelete={() => handleDeleteTask(task)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Completed Today */}
          {completedTasks.length > 0 && (
            <div className="rounded-xl border border-border-subtle bg-surface/60 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCompleted((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-200"
              >
                <span className="flex items-center gap-1.5">
                  {showCompleted ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <span>Completed ({completedTasks.length})</span>
                </span>
              </button>

              {showCompleted && (
                <div className="divide-y divide-border-subtle/50 border-t border-border-subtle/60">
                  {completedTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      isHydrated={isHydrated}
                      draggable={false}
                      isDragging={false}
                      isSlotMenuOpen={false}
                      customSlotInput=""
                      onToggleSlotMenu={() => {}}
                      onChangeCustomSlot={() => {}}
                      onSelectSlot={() => {}}
                      isDateMenuOpen={false}
                      onToggleDateMenu={() => {}}
                      onSetDueDate={() => {}}
                      onCycleRecurrence={() => {}}
                      onStartFocus={() => {}}
                      onToggle={() => handleToggleDone(task)}
                      onDelete={() => handleDeleteTask(task)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (40%): Pinned & Recent Active Notes */}
        <aside className="space-y-5 lg:col-span-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Pin className="h-3.5 w-3.5 text-accent" />
                <span>Pinned Notes</span>
              </h2>
              <Link
                href="/notes"
                className="text-xs text-slate-400 hover:text-accent transition-colors"
              >
                All notes →
              </Link>
            </div>

            {pinnedNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-subtle bg-surface/40 p-4 text-xs text-slate-500">
                Pin any key {activeWorkspace.name} note in the editor to keep it
                docked on your Today view.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pinnedNotes.map((note) => (
                  <NoteSummaryCard
                    key={note.id}
                    note={note}
                    isHydrated={isHydrated}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <FileText className="h-3.5 w-3.5 text-slate-400" />
                <span>Recent Active Notes</span>
              </h2>
              <Link
                href="/inbox"
                className="text-xs text-slate-400 hover:text-accent transition-colors"
              >
                Inbox →
              </Link>
            </div>

            {recentNotes.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-surface p-5 text-center text-xs text-slate-500">
                No recent notes in {activeWorkspace.name} yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentNotes.map((note) => (
                  <NoteSummaryCard
                    key={note.id}
                    note={note}
                    isHydrated={isHydrated}
                  />
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function TaskRow({
  task,
  isHydrated,
  draggable,
  isDragging,
  onDragStart,
  onDragEnd,
  isSlotMenuOpen,
  customSlotInput,
  onToggleSlotMenu,
  onChangeCustomSlot,
  onSelectSlot,
  isDateMenuOpen,
  onToggleDateMenu,
  onSetDueDate,
  onCycleRecurrence,
  onStartFocus,
  onToggle,
  onDelete,
}: {
  task: DashboardTask;
  isHydrated: boolean;
  draggable: boolean;
  isDragging: boolean;
  onDragStart?: (event: React.DragEvent) => void;
  onDragEnd?: () => void;
  isSlotMenuOpen: boolean;
  customSlotInput: string;
  onToggleSlotMenu: () => void;
  onChangeCustomSlot: (value: string) => void;
  onSelectSlot: (slot: string | null) => void;
  isDateMenuOpen: boolean;
  onToggleDateMenu: () => void;
  onSetDueDate: (iso: string | null) => void;
  onCycleRecurrence: () => void;
  onStartFocus: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const linkedNoteHref = task.note
    ? task.note.isInbox
      ? `/inbox?noteId=${task.note.id}`
      : `/notes?noteId=${task.note.id}`
    : null;
  const dueInfo = isHydrated
    ? classifyDueDate(task.dueDate, task.isDone)
    : null;

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={`group flex items-start gap-2.5 px-3 py-2.5 transition-all hover:bg-surface-hover/50 ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "opacity-45" : ""}`}
    >
      {draggable ? (
        <span
          className="mt-1 hidden shrink-0 text-slate-600 transition-colors group-hover:text-slate-400 sm:inline"
          title="Drag to assign or change time block"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
      ) : (
        <span className="hidden w-3.5 shrink-0 sm:inline" />
      )}

      <button
        type="button"
        role="checkbox"
        aria-checked={task.isDone}
        onClick={onToggle}
        className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-all ${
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
            className={`text-sm leading-snug ${
              task.isDone ? "line-through text-slate-500" : "text-slate-100"
            }`}
          >
            {task.title}
          </p>

          <div className="flex shrink-0 items-center gap-0.5">
            {!task.isDone && (
              <button
                type="button"
                onClick={onStartFocus}
                title="Start Focus Timer for this task"
                aria-label="Start Focus Timer"
                className="rounded p-1 text-slate-500 transition-opacity hover:bg-canvas hover:text-accent sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
              >
                <Play className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete task"
              className="rounded p-1 text-slate-600 opacity-0 transition-opacity hover:bg-canvas hover:text-rose-400 group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Metadata Chips: 1-Tap Time Slot Picker + Due Date/Overdue + Recurrence + Project + Linked Note */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {!task.isDone && (
            <div className="relative" data-task-popover>
              <button
                type="button"
                onClick={onToggleSlotMenu}
                title="Pick or edit time block (touch & desktop friendly)"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition-all ${
                  task.timeBlock
                    ? "border-accent-border bg-accent-soft font-mono font-medium text-accent hover:brightness-110"
                    : "border-transparent text-slate-500 hover:border-border-subtle hover:bg-canvas hover:text-slate-300 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                }`}
              >
                <Clock className="h-3 w-3" />
                <span>{task.timeBlock ?? "+ Time"}</span>
              </button>

              {isSlotMenuOpen && (
                <div className="absolute left-0 z-30 mt-1 w-52 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-2xl space-y-1">
                  <p className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Pick Time Block
                  </p>
                  <div className="grid grid-cols-1 gap-0.5 max-h-44 overflow-y-auto">
                    {DEFAULT_TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => onSelectSlot(slot)}
                        className={`flex items-center justify-between rounded-lg px-2 py-1 text-left font-mono text-[11px] ${
                          task.timeBlock === slot
                            ? "bg-accent-soft text-accent"
                            : "text-slate-300 hover:bg-surface-hover"
                        }`}
                      >
                        <span>{slot}</span>
                        {task.timeBlock === slot && (
                          <Check className="h-3 w-3" />
                        )}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onSelectSlot(customSlotInput.trim() || null);
                    }}
                    className="flex items-center gap-1 border-t border-border-subtle pt-1.5"
                  >
                    <input
                      type="text"
                      value={customSlotInput}
                      onChange={(e) => onChangeCustomSlot(e.target.value)}
                      placeholder="Custom e.g. 10:00 - 11:00"
                      className="w-full rounded border border-border-subtle bg-canvas px-2 py-1 font-mono text-[10px] text-slate-100 placeholder:text-slate-600 focus:border-accent-border focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-accent px-2 py-1 text-[10px] font-medium text-white"
                    >
                      Set
                    </button>
                  </form>
                  {task.timeBlock && (
                    <button
                      type="button"
                      onClick={() => onSelectSlot(null)}
                      className="w-full rounded-lg px-2 py-1 text-left text-[11px] text-slate-500 hover:bg-surface-hover hover:text-rose-300"
                    >
                      Clear time block
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Due Date / Overdue Picker */}
          {!task.isDone && (
            <div className="relative" data-task-popover>
              <button
                type="button"
                onClick={onToggleDateMenu}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors ${
                  dueInfo?.isOverdue
                    ? "border-rose-500/45 bg-rose-500/15 font-medium text-rose-300"
                    : dueInfo?.label
                    ? "border-border-subtle bg-canvas text-slate-300 hover:border-slate-600"
                    : "border-transparent text-slate-500 hover:border-border-subtle hover:bg-canvas hover:text-slate-300 sm:opacity-0 sm:group-hover:opacity-100"
                }`}
              >
                {dueInfo?.isOverdue ? (
                  <AlertCircle className="h-3 w-3" />
                ) : (
                  <Calendar className="h-3 w-3" />
                )}
                <span>{dueInfo?.label ?? "+ Due"}</span>
              </button>

              {isDateMenuOpen && (
                <div className="absolute left-0 z-30 mt-1 w-40 rounded-xl border border-border-subtle bg-surface p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => onSetDueDate(localOffsetDateIso(0))}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-surface-hover"
                  >
                    <span>Today</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDueDate(localOffsetDateIso(1))}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-surface-hover"
                  >
                    <span>Tomorrow</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDueDate(localOffsetDateIso(7))}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-surface-hover"
                  >
                    <span>Next Week</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDueDate(null)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-500 hover:bg-surface-hover hover:text-rose-300"
                  >
                    <span>Clear Date</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Recurrence Toggle */}
          {!task.isDone && (
            <button
              type="button"
              onClick={onCycleRecurrence}
              title="Click to cycle recurrence: Once -> Daily -> Weekly"
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 capitalize transition-all ${
                task.recurrence !== "none"
                  ? "border-accent-border bg-accent-soft text-accent"
                  : "border-transparent text-slate-500 hover:border-border-subtle hover:bg-canvas hover:text-slate-300 sm:opacity-0 sm:group-hover:opacity-100"
              }`}
            >
              <Repeat className="h-3 w-3" />
              <span>{task.recurrence === "none" ? "Repeat" : task.recurrence}</span>
            </button>
          )}

          {task.project && (
            <Link
              href={`/projects/${task.project.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-slate-300 hover:border-slate-600"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: task.project.color }}
              />
              <span>{task.project.name}</span>
            </Link>
          )}

          {task.note && linkedNoteHref && (
            <Link
              href={linkedNoteHref}
              className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-slate-300 transition-colors hover:border-accent-border hover:text-accent"
            >
              <FileText className="h-3 w-3 shrink-0 text-accent" />
              <span className="truncate">{task.note.title}</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function NoteSummaryCard({
  note,
  isHydrated,
}: {
  note: DashboardNote;
  isHydrated: boolean;
}) {
  const href = note.isInbox
    ? `/inbox?noteId=${note.id}`
    : `/notes?noteId=${note.id}`;
  const excerpt = stripMarkdown(note.contentMd);

  return (
    <Link
      href={href}
      className="group block rounded-xl border border-border-subtle bg-surface p-4 transition-all hover:border-accent-border hover:bg-surface-hover/70"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="line-clamp-1 text-sm font-medium text-slate-100 group-hover:text-accent transition-colors">
          {note.title || "Untitled Note"}
        </h3>
        <div className="flex shrink-0 items-center gap-1.5">
          {note.isPinned && <Pin className="h-3.5 w-3.5 text-accent" />}
          {isHydrated && (
            <span className="text-[11px] text-slate-500">
              {formatRelativeTime(note.updatedAt)}
            </span>
          )}
        </div>
      </div>

      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
        {excerpt || "Open to write in Markdown..."}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        {note.isInbox ? (
          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
            Inbox
          </span>
        ) : note.project ? (
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: note.project.color }}
            />
            <span>{note.project.name}</span>
          </span>
        ) : null}

        {note.taskCount > 0 && (
          <span className="text-slate-500">
            • {note.taskCount} linked {note.taskCount === 1 ? "task" : "tasks"}
          </span>
        )}
      </div>
    </Link>
  );
}
