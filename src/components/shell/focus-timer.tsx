"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toggleTaskDoneAction } from "@/app/actions/tasks";
import { useWorkspace } from "@/components/workspace/workspace-context";

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5 soft triad

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // Audio playback blocked by browser autoplay policy — fail silently
  }
}

export function FocusTimer() {
  const { focusSession, stopFocusTimer, activeSlug, adjustTaskCount } =
    useWorkspace();

  if (!focusSession) return null;

  return (
    <FocusTimerCard
      key={`${focusSession.taskId}-${focusSession.startedAt}`}
      taskId={focusSession.taskId}
      title={focusSession.title}
      timeBlock={focusSession.timeBlock}
      initialDurationSec={focusSession.durationSec}
      activeSlug={activeSlug}
      onStop={stopFocusTimer}
      onAdjustTaskCount={adjustTaskCount}
    />
  );
}

function FocusTimerCard({
  taskId,
  title,
  timeBlock,
  initialDurationSec,
  activeSlug,
  onStop,
  onAdjustTaskCount,
}: {
  taskId: string;
  title: string;
  timeBlock: string | null;
  initialDurationSec: number;
  activeSlug: "work" | "personal";
  onStop: () => void;
  onAdjustTaskCount: (slug: "work" | "personal", delta: number) => void;
}) {
  const router = useRouter();
  const [durationSec, setDurationSec] = useState(initialDurationSec);
  const [remainingSec, setRemainingSec] = useState(initialDurationSec);
  const [isRunning, setIsRunning] = useState(true);
  const [runKey, setRunKey] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isCompleting, startCompleting] = useTransition();

  // Drift-free wall-clock end timestamp (accurate even when browser tab sleeps)
  const endTimeRef = useRef<number | null>(null);
  const remainingRef = useRef(initialDurationSec);
  const soundEnabledRef = useRef(soundEnabled);
  const originalTitleRef = useRef<string | null>(null);

  useEffect(() => {
    remainingRef.current = remainingSec;
  }, [remainingSec]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (!isRunning) {
      endTimeRef.current = null;
      return;
    }

    // Anchor target end time once when starting/resuming
    endTimeRef.current = Date.now() + remainingRef.current * 1000;

    const tick = () => {
      if (endTimeRef.current === null) return;
      const nextRemaining = Math.max(
        0,
        Math.ceil((endTimeRef.current - Date.now()) / 1000)
      );
      setRemainingSec(nextRemaining);

      if (nextRemaining === 0) {
        endTimeRef.current = null;
        setIsRunning(false);
        if (soundEnabledRef.current) {
          playCompletionChime();
        }
      }
    };

    const interval = window.setInterval(tick, 250);
    const handleVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isRunning, runKey]);

  // Show live countdown in browser tab title and restore cleanly on unmount
  useEffect(() => {
    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }
    if (remainingSec === 0) {
      document.title = `✓ Done — ${title} | Kanso`;
    } else if (isRunning) {
      document.title = `[${formatClock(remainingSec)}] ${title} — Kanso`;
    } else {
      document.title = `[Paused ${formatClock(remainingSec)}] Kanso`;
    }
  }, [remainingSec, isRunning, title]);

  useEffect(() => {
    return () => {
      if (originalTitleRef.current !== null) {
        document.title = originalTitleRef.current;
      }
    };
  }, []);

  const progress =
    durationSec > 0
      ? Math.min(100, ((durationSec - remainingSec) / durationSec) * 100)
      : 0;
  const isFinished = remainingSec === 0;

  function applyPresetMinutes(minutes: number) {
    const secs = minutes * 60;
    remainingRef.current = secs;
    setDurationSec(secs);
    setRemainingSec(secs);
    setIsRunning(true);
    setRunKey((prev) => prev + 1);
  }

  function handleReset() {
    remainingRef.current = durationSec;
    endTimeRef.current = null;
    setRemainingSec(durationSec);
    setIsRunning(false);
  }

  function handleCompleteTask() {
    startCompleting(async () => {
      const result = await toggleTaskDoneAction({
        id: taskId,
        workspaceSlug: activeSlug,
        isDone: true,
      });
      if (result.ok) {
        onAdjustTaskCount(activeSlug, -1);
        if (result.spawnedTaskId) {
          onAdjustTaskCount(activeSlug, 1);
        }
        onStop();
        router.refresh();
      }
    });
  }

  return (
    <div
      role="region"
      aria-label="Focus Timer"
      className="fixed right-4 bottom-20 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-accent-border bg-surface shadow-2xl lg:bottom-5"
    >
      {/* Top Progress Line */}
      <div className="h-1 w-full bg-canvas">
        <div
          className="h-full bg-accent transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-accent">
              <Timer className="h-3.5 w-3.5 shrink-0" />
              <span>{isFinished ? "Focus complete!" : "Focus Session"}</span>
              {timeBlock && (
                <span className="font-mono text-[10px] text-slate-400">
                  ({timeBlock})
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-slate-100">
              {title}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="rounded p-1 text-slate-500 hover:bg-surface-hover hover:text-slate-200"
              aria-label={soundEnabled ? "Mute completion chime" : "Enable completion chime"}
              title={soundEnabled ? "Sound on" : "Sound muted"}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onStop}
              className="rounded p-1 text-slate-500 hover:bg-surface-hover hover:text-slate-200"
              aria-label="Close focus timer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatClock(remainingSec)}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsRunning((prev) => !prev)}
              disabled={isFinished}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-canvas text-slate-200 hover:border-accent-border hover:text-accent disabled:opacity-40"
              aria-label={isRunning ? "Pause timer" : "Resume timer"}
            >
              {isRunning ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-canvas text-slate-400 hover:text-slate-100"
              aria-label="Reset timer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={isCompleting}
              onClick={handleCompleteTask}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[10px]">
          <span className="text-slate-500">Preset:</span>
          {[25, 45, 90].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => applyPresetMinutes(mins)}
              className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
                durationSec === mins * 60
                  ? "border-accent-border bg-accent-soft text-accent"
                  : "border-border-subtle bg-canvas text-slate-400 hover:text-slate-200"
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
