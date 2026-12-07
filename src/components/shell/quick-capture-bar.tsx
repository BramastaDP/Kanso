"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Clock,
  CloudOff,
  FileText,
  Inbox,
  Loader2,
  Menu,
  RefreshCw,
  Repeat,
  Sparkles,
} from "lucide-react";
import {
  quickCaptureAction,
  type QuickCaptureInput,
} from "@/app/actions/workspace";
import { useWorkspace } from "@/components/workspace/workspace-context";
import {
  enqueueOfflineCapture,
  listOfflineCaptures,
  removeOfflineCapture,
} from "@/lib/offline-queue";
import { parseSmartCapture } from "@/lib/smart-capture";
import type { WorkspaceSlug } from "@/lib/workspace";

interface FeedbackState {
  kind: "success" | "error" | "offline";
  message: string;
}

export function QuickCaptureBar() {
  const router = useRouter();
  const {
    activeSlug,
    workspaces,
    setMobileSidebarOpen,
    incrementInboxCount,
    incrementTaskCount,
    registerQuickCaptureInput,
  } = useWorkspace();

  const [captureType, setCaptureType] = useState<"note" | "task">("note");
  const [targetOverride, setTargetOverride] = useState<{
    forActiveSlug: WorkspaceSlug;
    slug: WorkspaceSlug;
  } | null>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [timeBlock, setTimeBlock] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const targetSlug: WorkspaceSlug =
    targetOverride && targetOverride.forActiveSlug === activeSlug
      ? targetOverride.slug
      : activeSlug;

  const targetWorkspace = workspaces[targetSlug];

  // Live smart-capture parser (#Project, @09:00-10:30, !tomorrow, !daily, !weekly)
  const parsed = useMemo(
    () => parseSmartCapture(title, targetWorkspace.projects),
    [title, targetWorkspace.projects]
  );

  const flushOfflineQueue = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const queued = await listOfflineCaptures();
    setQueuedCount(queued.length);
    if (queued.length === 0) return;

    setIsSyncingQueue(true);
    let synced = 0;

    for (const item of queued) {
      try {
        const result = await quickCaptureAction(item.payload);
        if (result.ok) {
          await removeOfflineCapture(item.id);
          synced += 1;
        }
      } catch {
        break;
      }
    }

    const remaining = await listOfflineCaptures();
    setQueuedCount(remaining.length);
    setIsSyncingQueue(false);

    if (synced > 0) {
      setFeedback({
        kind: "success",
        message: `Synced ${synced} offline ${synced === 1 ? "capture" : "captures"} to PostgreSQL`,
      });
      router.refresh();
    }
  }, [router]);

  // Check & flush offline queue on mount and whenever browser comes back online
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void flushOfflineQueue();
    }, 0);
    const handleOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", handleOnline);
    };
  }, [flushOfflineQueue]);

  // Auto-dismiss transient capture feedback
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function queueOffline(payload: QuickCaptureInput) {
    await enqueueOfflineCapture(payload);
    const items = await listOfflineCaptures();
    setQueuedCount(items.length);
    setTitle("");
    setDetails("");
    setTimeBlock("");
    setShowExtra(false);
    setFeedback({
      kind: "offline",
      message: `Saved offline (${items.length} queued) — will auto-sync when online`,
    });
  }

  function submitCapture() {
    const cleanTitle = parsed.cleanTitle || title.trim();
    if (!cleanTitle || isPending) return;

    const payload: QuickCaptureInput = {
      type: captureType,
      workspaceSlug: targetSlug,
      title: cleanTitle,
      contentMd: captureType === "note" ? details : undefined,
      projectId: parsed.matchedProject?.id ?? null,
      timeBlock:
        captureType === "task"
          ? timeBlock.trim() || parsed.timeBlock || null
          : null,
      dueDate: captureType === "task" ? parsed.dueDateIso ?? undefined : undefined,
      dueToday: true,
      recurrence: captureType === "task" ? parsed.recurrence : "none",
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      void queueOffline(payload);
      return;
    }

    startTransition(async () => {
      try {
        const result = await quickCaptureAction(payload);

        if (!result.ok) {
          setFeedback({ kind: "error", message: result.error });
          return;
        }

        if (result.type === "note") {
          if (!result.filedToProject) {
            incrementInboxCount(result.workspaceSlug);
          }
        } else {
          incrementTaskCount(result.workspaceSlug);
        }

        setTitle("");
        setDetails("");
        setTimeBlock("");
        setShowExtra(false);
        setFeedback({
          kind: "success",
          message:
            result.type === "note"
              ? result.filedToProject && parsed.matchedProject
                ? `Filed note to ${parsed.matchedProject.name}`
                : `Saved to ${workspaces[result.workspaceSlug].name} Inbox`
              : `Task added to ${workspaces[result.workspaceSlug].name}`,
        });

        router.refresh();
        inputRef.current?.focus();
      } catch {
        await queueOffline(payload);
      }
    });
  }

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    submitCapture();
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      submitCapture();
    }
  }

  function toggleTargetWorkspace() {
    const nextSlug: WorkspaceSlug = targetSlug === "work" ? "personal" : "work";
    setTargetOverride({ forActiveSlug: activeSlug, slug: nextSlug });
  }

  const hasSmartTokens = Boolean(
    parsed.matchedProject ||
      parsed.timeBlock ||
      parsed.dueDateLabel ||
      parsed.recurrence !== "none"
  );

  return (
    <header className="sticky top-0 z-20 border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
        <form onSubmit={handleFormSubmit} onKeyDown={handleKeyDown} className="space-y-2">
          <div className="flex items-center gap-2">
            {/* Mobile Sidebar Menu Button */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-slate-300 hover:bg-surface-hover lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Quick Capture Unified Bar */}
            <div className="flex flex-1 flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 transition-colors focus-within:border-accent-border sm:flex-nowrap">
              {/* Note / Task Segmented Toggle */}
              <div
                role="group"
                aria-label="Capture type"
                className="flex shrink-0 items-center rounded-lg border border-border-subtle bg-canvas p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setCaptureType("note")}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    captureType === "note"
                      ? "bg-surface text-slate-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureType("task")}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    captureType === "task"
                      ? "bg-surface text-slate-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>Task</span>
                </button>
              </div>

              {/* Capture Input */}
              <input
                ref={(el) => {
                  inputRef.current = el;
                  registerQuickCaptureInput(el);
                }}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  captureType === "note"
                    ? `Quick capture to ${targetWorkspace.name} Inbox... (#project)`
                    : `Quick task for ${targetWorkspace.name}... (#project @09:00-10:30 !tomorrow !daily)`
                }
                disabled={isPending}
                className="min-w-[160px] flex-1 bg-transparent px-1.5 py-1 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />

              {/* Expand Extra Fields (Optional Body / Time Block) */}
              <button
                type="button"
                onClick={() => setShowExtra((prev) => !prev)}
                className={`hidden items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors sm:flex ${
                  showExtra
                    ? "bg-canvas text-slate-200 border border-border-subtle"
                    : "text-slate-500 hover:text-slate-300"
                }`}
                title={captureType === "note" ? "Add note body" : "Add time block"}
              >
                {captureType === "note" ? (
                  <>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showExtra ? "rotate-180" : ""
                      }`}
                    />
                    <span>Body</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5" />
                    <span>Time</span>
                  </>
                )}
              </button>

              {/* Target Workspace Pill Selector */}
              <button
                type="button"
                onClick={toggleTargetWorkspace}
                title="Click to switch capture destination workspace"
                className="flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all hover:brightness-110"
                style={{
                  borderColor: `${targetWorkspace.themeColor}55`,
                  backgroundColor: `${targetWorkspace.themeColor}1F`,
                  color: targetWorkspace.themeColor,
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: targetWorkspace.themeColor }}
                />
                <span>{targetWorkspace.name}</span>
              </button>

              {/* Save to Inbox / Add Task CTA */}
              <button
                type="submit"
                disabled={isPending || !title.trim()}
                className="flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: targetWorkspace.themeColor }}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Inbox className="h-3.5 w-3.5" />
                )}
                <span>
                  {captureType === "note"
                    ? parsed.matchedProject
                      ? "Save to Project"
                      : "Save to Inbox"
                    : "Add Task"}
                </span>
                <kbd className="ml-0.5 hidden rounded bg-black/25 px-1 py-0.5 font-mono text-[10px] text-white/80 md:inline">
                  ⌘↵
                </kbd>
              </button>
            </div>
          </div>

          {/* Live Smart-Parsed Token Chips */}
          {hasSmartTokens && (
            <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px]">
              <span className="text-slate-500">Smart capture:</span>
              {parsed.matchedProject && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-slate-200">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: parsed.matchedProject.color }}
                  />
                  {parsed.matchedProject.name}
                </span>
              )}
              {captureType === "task" && parsed.timeBlock && (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-border bg-accent-soft px-2 py-0.5 font-mono text-accent">
                  <Clock className="h-3 w-3" />
                  {parsed.timeBlock}
                </span>
              )}
              {captureType === "task" && parsed.dueDateLabel && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-slate-300">
                  <Calendar className="h-3 w-3 text-accent" />
                  {parsed.dueDateLabel}
                </span>
              )}
              {captureType === "task" && parsed.recurrence !== "none" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2 py-0.5 capitalize text-slate-300">
                  <Repeat className="h-3 w-3 text-accent" />
                  {parsed.recurrence}
                </span>
              )}
            </div>
          )}

          {/* Optional Secondary Drawer (Markdown body or Time block) */}
          {showExtra && (
            <div className="rounded-lg border border-border-subtle bg-surface/80 p-2.5">
              {captureType === "note" ? (
                <textarea
                  rows={2}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Optional Markdown details... (Cmd/Ctrl + Enter to save)"
                  className="w-full resize-none bg-transparent text-xs leading-relaxed text-slate-200 placeholder:text-slate-500 focus:outline-none"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={timeBlock}
                    onChange={(e) => setTimeBlock(e.target.value)}
                    placeholder='Optional time block, e.g. "09:00 - 10:30"'
                    className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Offline Queue Indicator */}
          {queuedCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
              <span className="flex items-center gap-2">
                <CloudOff className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {queuedCount} offline{" "}
                  {queuedCount === 1 ? "capture" : "captures"} waiting to sync
                </span>
              </span>
              <button
                type="button"
                disabled={isSyncingQueue}
                onClick={() => void flushOfflineQueue()}
                className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/25 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isSyncingQueue ? "animate-spin" : ""}`}
                />
                <span>{isSyncingQueue ? "Syncing..." : "Sync now"}</span>
              </button>
            </div>
          )}

          {/* Transient Capture Feedback */}
          {feedback && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                feedback.kind === "success"
                  ? "border-accent-border bg-accent-soft text-slate-100"
                  : feedback.kind === "offline"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-300"
              }`}
            >
              {feedback.kind === "success" ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" />
              ) : feedback.kind === "offline" ? (
                <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </form>
      </div>
    </header>
  );
}
