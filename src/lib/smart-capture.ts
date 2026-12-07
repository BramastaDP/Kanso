import { localOffsetDateIso } from "@/lib/date-helpers";
import type { ProjectSummary } from "@/lib/workspace";

export interface SmartCaptureParsed {
  cleanTitle: string;
  matchedProject: ProjectSummary | null;
  timeBlock: string | null;
  dueDateIso: string | null;
  dueDateLabel: string | null;
  recurrence: "none" | "daily" | "weekly";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function utcDayIso(now: Date, offsetDays: number): string {
  return localOffsetDateIso(offsetDays, now);
}

function normalizeTimeRange(token: string): string | null {
  // Matches @09:00-10:30, @9:00-10:30, @09:00 - 10:30, or single @14:00
  const rangeMatch = token.match(
    /^(\d{1,2}):(\d{2})(?:-(\d{1,2}):(\d{2}))?$/
  );
  if (!rangeMatch) return null;

  const startH = Number(rangeMatch[1]);
  const startM = Number(rangeMatch[2]);
  if (startH > 23 || startM > 59) return null;

  if (rangeMatch[3] !== undefined && rangeMatch[4] !== undefined) {
    const endH = Number(rangeMatch[3]);
    const endM = Number(rangeMatch[4]);
    if (endH > 23 || endM > 59) return null;
    return `${pad2(startH)}:${pad2(startM)} - ${pad2(endH)}:${pad2(endM)}`;
  }

  const defaultEndH = Math.min(23, startH + 1);
  return `${pad2(startH)}:${pad2(startM)} - ${pad2(defaultEndH)}:${pad2(startM)}`;
}

/**
 * Parses zero-friction inline tokens from Quick Capture input:
 * - #ProjectName  -> matches active project in target workspace
 * - @09:00-10:30  -> extracts normalized timeBlock (or @14:00 -> 14:00 - 15:00)
 * - !today | !tomorrow | !nextweek -> sets dueDate
 * - !daily | !weekly -> sets recurrence rule
 */
export function parseSmartCapture(
  rawInput: string,
  projects: ProjectSummary[],
  now = new Date()
): SmartCaptureParsed {
  let matchedProject: ProjectSummary | null = null;
  let timeBlock: string | null = null;
  let dueDateIso: string | null = null;
  let dueDateLabel: string | null = null;
  let recurrence: "none" | "daily" | "weekly" = "none";

  const remainingTokens: string[] = [];
  const words = rawInput.trim().split(/\s+/).filter(Boolean);

  for (const word of words) {
    // 1. Project tag: #Platform, #Health, #Launch
    if (word.startsWith("#") && word.length > 1 && !matchedProject) {
      const needle = word.slice(1).toLowerCase().replace(/[-_]/g, " ");
      const found =
        projects.find((p) => p.name.toLowerCase() === needle) ??
        projects.find((p) => p.name.toLowerCase().startsWith(needle)) ??
        projects.find((p) => p.name.toLowerCase().includes(needle));
      if (found) {
        matchedProject = found;
        continue;
      }
    }

    // 2. Time block tag: @09:00-10:30 or @14:00
    if (word.startsWith("@") && word.length > 3 && !timeBlock) {
      const normalized = normalizeTimeRange(word.slice(1));
      if (normalized) {
        timeBlock = normalized;
        continue;
      }
    }

    // 3. Date & recurrence directives: !today, !tomorrow, !nextweek, !daily, !weekly
    if (word.startsWith("!") && word.length > 2) {
      const directive = word.slice(1).toLowerCase();
      if (directive === "today") {
        dueDateIso = utcDayIso(now, 0);
        dueDateLabel = "Today";
        continue;
      }
      if (directive === "tomorrow" || directive === "tmr") {
        dueDateIso = utcDayIso(now, 1);
        dueDateLabel = "Tomorrow";
        continue;
      }
      if (directive === "nextweek" || directive === "week") {
        dueDateIso = utcDayIso(now, 7);
        dueDateLabel = "Next week";
        continue;
      }
      if (directive === "daily") {
        recurrence = "daily";
        continue;
      }
      if (directive === "weekly") {
        recurrence = "weekly";
        continue;
      }
    }

    remainingTokens.push(word);
  }

  return {
    cleanTitle: remainingTokens.join(" ").trim(),
    matchedProject,
    timeBlock,
    dueDateIso,
    dueDateLabel,
    recurrence,
  };
}
