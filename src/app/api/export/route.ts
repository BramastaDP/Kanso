import JSZip from "jszip";
import { NextResponse } from "next/server";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizeWorkspaceSlug } from "@/lib/workspace";
import {
  ensureDefaultWorkspaces,
  getActiveWorkspaceSlug,
} from "@/lib/workspace-server";

function sanitizeFilename(input: string, fallback = "untitled"): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return cleaned || fallback;
}

export async function GET(request: Request) {
  const authError = await requireServerAuth();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  const forwarded = request.headers.get("x-forwarded-for");
  const rate = checkRateLimit(
    `export:${forwarded?.split(",")[0]?.trim() || "local"}`,
    10,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many export requests. Try again in ${rate.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const requestedSlug = searchParams.get("workspace");
  const workspaceSlug = requestedSlug
    ? normalizeWorkspaceSlug(requestedSlug)
    : await getActiveWorkspaceSlug();

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Database not configured." },
      { status: 503 }
    );
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[workspaceSlug];

    const [notes, tasks, projects] = await Promise.all([
      prisma.note.findMany({
        where: { workspaceId: ws.id },
        orderBy: { updatedAt: "desc" },
        include: { project: { select: { name: true } } },
      }),
      prisma.task.findMany({
        where: { workspaceId: ws.id },
        orderBy: [{ isDone: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
        include: {
          project: { select: { name: true } },
          note: { select: { title: true } },
        },
      }),
      prisma.project.findMany({
        where: { workspaceId: ws.id },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const zip = new JSZip();
    const todayStamp = new Date().toISOString().slice(0, 10);

    zip.file(
      "README.md",
      [
        `# Kanso Backup — ${ws.name} Workspace`,
        "",
        `- Exported: ${new Date().toISOString()}`,
        `- Projects: ${projects.length}`,
        `- Notes: ${notes.length}`,
        `- Tasks: ${tasks.length}`,
      ].join("\n")
    );

    for (const note of notes) {
      const slug = sanitizeFilename(note.title, "note");
      const shortId = note.id.slice(-6);
      const frontmatter = [
        "---",
        `title: "${note.title.replace(/"/g, '\\"')}"`,
        `workspace: "${ws.slug}"`,
        `inbox: ${note.isInbox}`,
        `pinned: ${note.isPinned}`,
        note.project ? `project: "${note.project.name.replace(/"/g, '\\"')}"` : null,
        `createdAt: "${note.createdAt.toISOString()}"`,
        `updatedAt: "${note.updatedAt.toISOString()}"`,
        "---",
        "",
        `# ${note.title}`,
        "",
        note.contentMd,
      ]
        .filter((line) => line !== null)
        .join("\n");

      const folder = note.isInbox
        ? "inbox"
        : note.project
        ? `projects/${sanitizeFilename(note.project.name, "project")}`
        : "notes";

      zip.file(`${folder}/${slug}-${shortId}.md`, frontmatter);
    }

    const openTasks = tasks.filter((t) => !t.isDone);
    const doneTasks = tasks.filter((t) => t.isDone);

    const formatTaskLine = (t: (typeof tasks)[number]) => {
      const meta: string[] = [];
      if (t.timeBlock) meta.push(`@${t.timeBlock}`);
      if (t.dueDate) meta.push(`due:${t.dueDate.toISOString().slice(0, 10)}`);
      if (t.recurrence !== "none") meta.push(`repeat:${t.recurrence}`);
      if (t.project) meta.push(`#${t.project.name}`);
      if (t.note) meta.push(`[[${t.note.title}]]`);
      return `- [${t.isDone ? "x" : " "}] ${t.title}${meta.length ? ` (${meta.join(" · ")})` : ""}`;
    };

    zip.file(
      "tasks.md",
      [
        `# ${ws.name} Tasks`,
        "",
        `## Open (${openTasks.length})`,
        ...(openTasks.length ? openTasks.map(formatTaskLine) : ["_No open tasks._"]),
        "",
        `## Completed (${doneTasks.length})`,
        ...(doneTasks.length ? doneTasks.map(formatTaskLine) : ["_No completed tasks._"]),
      ].join("\n")
    );

    const buffer = await zip.generateAsync({ type: "uint8array" });
    const filename = `kanso-${ws.slug}-backup-${todayStamp}.zip`;

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Kanso] Export failed:", error);
    return NextResponse.json(
      { error: "Failed to generate backup archive." },
      { status: 500 }
    );
  }
}
