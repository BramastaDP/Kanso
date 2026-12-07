export type DueBucket = "overdue" | "today" | "upcoming" | "none";

export interface DueClassification {
  bucket: DueBucket;
  label: string | null;
  isOverdue: boolean;
}

/**
 * Produces an ISO timestamp anchored at 12:00 UTC for the user's LOCAL calendar date
 * (+ offsetDays). Anchoring at noon UTC ensures the calendar date stays identical
 * across timezones from UTC-11 through UTC+12 (including WIB UTC+7).
 */
export function localOffsetDateIso(offsetDays = 0, now = new Date()): string {
  const localTarget = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays
  );
  return new Date(
    Date.UTC(
      localTarget.getFullYear(),
      localTarget.getMonth(),
      localTarget.getDate(),
      12,
      0,
      0
    )
  ).toISOString();
}

/**
 * Computes integer day difference between a dueDate ISO string and the user's local today.
 * Negative = overdue, 0 = today, 1 = tomorrow, >1 = future.
 */
export function getLocalDayDiff(dueDateIso: string, now = new Date()): number {
  const due = new Date(dueDateIso);
  const dueDayUtc = Date.UTC(
    due.getUTCFullYear(),
    due.getUTCMonth(),
    due.getUTCDate()
  );
  const localTodayUtc = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  return Math.round((dueDayUtc - localTodayUtc) / 86_400_000);
}

export function classifyDueDate(
  dueDateIso: string | null,
  isDone: boolean,
  now = new Date()
): DueClassification {
  if (!dueDateIso) {
    return { bucket: "none", label: null, isOverdue: false };
  }

  const diffDays = getLocalDayDiff(dueDateIso, now);
  if (diffDays < 0) {
    return {
      bucket: "overdue",
      label: isDone
        ? new Date(dueDateIso).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })
        : diffDays === -1
        ? "Overdue (1d)"
        : `Overdue (${Math.abs(diffDays)}d)`,
      isOverdue: !isDone,
    };
  }

  if (diffDays === 0) {
    return { bucket: "today", label: "Today", isOverdue: false };
  }

  if (diffDays === 1) {
    return { bucket: "upcoming", label: "Tomorrow", isOverdue: false };
  }

  return {
    bucket: "upcoming",
    label: new Date(dueDateIso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
    isOverdue: false,
  };
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const diffMin = Math.floor((nowMs - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
