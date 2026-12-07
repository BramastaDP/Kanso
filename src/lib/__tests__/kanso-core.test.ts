import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  verifyPasscode,
  verifySessionToken,
} from "@/lib/auth";
import {
  classifyDueDate,
  getLocalDayDiff,
  localOffsetDateIso,
} from "@/lib/date-helpers";
import {
  extractWikiLinkTitles,
  toggleMarkdownCheckboxAtIndex,
  toggleMarkdownCheckboxAtLine,
  transformWikiLinksForPreview,
} from "@/lib/markdown-helpers";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseSmartCapture } from "@/lib/smart-capture";
import {
  createProjectSchema,
  quickCaptureSchema,
  updateProjectSchema,
} from "@/lib/validation";
import type { ProjectSummary } from "@/lib/workspace";

const WORK_PROJECTS: ProjectSummary[] = [
  {
    id: "proj_work_launch",
    workspaceId: "ws_work",
    name: "Q4 Product Launch",
    color: "#3B82F6",
    status: "active",
    noteCount: 2,
    taskCount: 3,
  },
  {
    id: "proj_work_platform",
    workspaceId: "ws_work",
    name: "Platform Architecture",
    color: "#60A5FA",
    status: "active",
    noteCount: 1,
    taskCount: 1,
  },
];

describe("Smart Quick Capture Parser & Workspace Isolation", () => {
  it("parses #project, @timeBlock, !tomorrow, and !daily cleanly", () => {
    const fixedNow = new Date("2026-12-06T10:00:00Z");
    const parsed = parseSmartCapture(
      "Review RFC #Platform @14:00-15:30 !tomorrow !daily",
      WORK_PROJECTS,
      fixedNow
    );

    expect(parsed.cleanTitle).toBe("Review RFC");
    expect(parsed.matchedProject?.id).toBe("proj_work_platform");
    expect(parsed.timeBlock).toBe("14:00 - 15:30");
    expect(parsed.dueDateLabel).toBe("Tomorrow");
    expect(parsed.dueDateIso).toBe("2026-12-07T12:00:00.000Z");
    expect(parsed.recurrence).toBe("daily");
  });

  it("expands single time token @09:00 into 1-hour block", () => {
    const parsed = parseSmartCapture("Deep work @9:00 !weekly", WORK_PROJECTS);
    expect(parsed.cleanTitle).toBe("Deep work");
    expect(parsed.timeBlock).toBe("09:00 - 10:00");
    expect(parsed.recurrence).toBe("weekly");
  });

  it("never matches projects outside the active workspace list (strict isolation)", () => {
    const parsed = parseSmartCapture(
      "Buy running shoes #Health @07:00-08:00",
      WORK_PROJECTS
    );
    expect(parsed.matchedProject).toBeNull();
    expect(parsed.cleanTitle).toBe("Buy running shoes #Health");
    expect(parsed.timeBlock).toBe("07:00 - 08:00");
  });
});

describe("Private Auth Session Tokens & Passcode Verification", () => {
  it("creates and verifies signed HMAC tokens and rejects tampered/expired tokens", async () => {
    const secret = "test-kanso-secret-key";
    const now = 1_796_500_000_000;

    const token = await createSessionToken({ secret, nowMs: now, ttlSeconds: 3600 });
    expect(await verifySessionToken(token, { secret, nowMs: now + 1000 })).toBe(true);

    // Expired token rejected
    expect(
      await verifySessionToken(token, { secret, nowMs: now + 3_700_000 })
    ).toBe(false);

    // Wrong secret rejected
    expect(
      await verifySessionToken(token, { secret: "other-secret", nowMs: now + 1000 })
    ).toBe(false);

    // Tampered token rejected
    const tampered = `${token.slice(0, -2)}ff`;
    expect(await verifySessionToken(tampered, { secret, nowMs: now + 1000 })).toBe(
      false
    );
  });

  it("verifies passcodes strictly", () => {
    expect(verifyPasscode("secret-123", "secret-123")).toBe(true);
    expect(verifyPasscode("secret-124", "secret-123")).toBe(false);
  });
});

describe("Interactive Markdown Helpers & Wiki-Links", () => {
  it("toggles the exact Nth checkbox and skips fenced code blocks", () => {
    const sample = [
      "# Checklist",
      "- [ ] First item",
      "```md",
      "- [ ] Ignored inside code block",
      "```",
      "- [x] Second real item",
    ].join("\n");

    const toggledSecond = toggleMarkdownCheckboxAtIndex(sample, 1);
    expect(toggledSecond).toContain("- [ ] First item");
    expect(toggledSecond).toContain("- [ ] Ignored inside code block");
    expect(toggledSecond).toContain("- [ ] Second real item");

    const toggledFirst = toggleMarkdownCheckboxAtIndex(toggledSecond, 0);
    expect(toggledFirst).toContain("- [x] First item");

    const toggledByLine = toggleMarkdownCheckboxAtLine(sample, 2);
    expect(toggledByLine).toContain("- [x] First item");
  });

  it("transforms workspace [[Wiki-Links]] into safe internal links without crossing workspaces", () => {
    const md = "Check [[Launch Readiness]] and [[Unknown Personal Note]]";
    expect(extractWikiLinkTitles(md)).toEqual([
      "Launch Readiness",
      "Unknown Personal Note",
    ]);

    const transformed = transformWikiLinksForPreview(md, [
      { id: "note_1", title: "Launch Readiness", isInbox: false },
    ]);
    expect(transformed).toContain("[↗ Launch Readiness](/notes?noteId=note_1)");
    expect(transformed).toContain("**[[Unknown Personal Note]]**");
  });
});

describe("Zod Validation & Rate Limiting", () => {
  it("validates capture & project inputs strictly", () => {
    expect(
      quickCaptureSchema.safeParse({
        type: "task",
        workspaceSlug: "work",
        title: "Ship Kanso v2",
        recurrence: "daily",
      }).success
    ).toBe(true);

    expect(
      quickCaptureSchema.safeParse({
        type: "task",
        workspaceSlug: "other",
        title: "Invalid workspace",
      }).success
    ).toBe(false);

    expect(
      updateProjectSchema.safeParse({
        id: "proj_1",
        workspaceSlug: "personal",
        name: "Health",
        color: "not-a-hex",
      }).success
    ).toBe(false);

    expect(
      createProjectSchema.safeParse({
        workspaceSlug: "personal",
        name: "Health",
        color: "#10B981",
      }).success
    ).toBe(true);
  });

  it("blocks requests exceeding sliding window limit", () => {
    const key = `test-limit-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
  });
});

describe("Local Timezone Date Classification (WIB-safe)", () => {
  it("classifies overdue, today, tomorrow, and upcoming consistently using local calendar day", () => {
    // 02:30 local time (where UTC date would still be yesterday in WIB UTC+7)
    const earlyMorningLocal = new Date(2026, 11, 7, 2, 30, 0);
    const todayIso = localOffsetDateIso(0, earlyMorningLocal);
    const yesterdayIso = localOffsetDateIso(-1, earlyMorningLocal);
    const tomorrowIso = localOffsetDateIso(1, earlyMorningLocal);

    expect(getLocalDayDiff(todayIso, earlyMorningLocal)).toBe(0);
    expect(classifyDueDate(todayIso, false, earlyMorningLocal)).toEqual({
      bucket: "today",
      label: "Today",
      isOverdue: false,
    });

    expect(classifyDueDate(yesterdayIso, false, earlyMorningLocal)).toEqual({
      bucket: "overdue",
      label: "Overdue (1d)",
      isOverdue: true,
    });

    expect(classifyDueDate(tomorrowIso, false, earlyMorningLocal)).toEqual({
      bucket: "upcoming",
      label: "Tomorrow",
      isOverdue: false,
    });

    // Completed overdue task should no longer flag as overdue
    expect(classifyDueDate(yesterdayIso, true, earlyMorningLocal).isOverdue).toBe(
      false
    );
  });
});
