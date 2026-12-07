import { NextResponse } from "next/server";
import { requireServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizeWorkspaceSlug } from "@/lib/workspace";
import {
  ensureDefaultWorkspaces,
  getActiveWorkspaceSlug,
} from "@/lib/workspace-server";

interface RawFtsNoteRow {
  id: string;
  title: string;
  contentMd: string;
  isInbox: boolean;
  isPinned: boolean;
  projectName: string | null;
  projectColor: string | null;
}

function cleanExcerpt(md: string): string {
  return md
    .replace(/[#*_`>-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export async function GET(request: Request) {
  const authError = await requireServerAuth();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  const forwarded = request.headers.get("x-forwarded-for");
  const rate = checkRateLimit(
    `search:${forwarded?.split(",")[0]?.trim() || "local"}`,
    90,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Search rate limit exceeded." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, 120);
  const requestedSlug = searchParams.get("workspace");
  const workspaceSlug = requestedSlug
    ? normalizeWorkspaceSlug(requestedSlug)
    : await getActiveWorkspaceSlug();

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      workspaceSlug,
      notes: [],
      tasks: [],
      projects: [],
    });
  }

  try {
    const workspaces = await ensureDefaultWorkspaces();
    const ws = workspaces[workspaceSlug];

    const notesPromise = query
      ? prisma
          .$queryRaw<RawFtsNoteRow[]>`
            SELECT
              n."id",
              n."title",
              n."contentMd",
              n."isInbox",
              n."isPinned",
              p."name" AS "projectName",
              p."color" AS "projectColor"
            FROM "Note" n
            LEFT JOIN "Project" p ON p."id" = n."projectId"
            WHERE n."workspaceId" = ${ws.id}
              AND (
                to_tsvector('simple', coalesce(n."title", '') || ' ' || coalesce(n."contentMd", ''))
                  @@ websearch_to_tsquery('simple', ${query})
                OR n."title" ILIKE ${`%${query}%`}
                OR n."contentMd" ILIKE ${`%${query}%`}
              )
            ORDER BY
              ts_rank(
                to_tsvector('simple', coalesce(n."title", '') || ' ' || coalesce(n."contentMd", '')),
                websearch_to_tsquery('simple', ${query})
              ) DESC,
              n."isPinned" DESC,
              n."updatedAt" DESC
            LIMIT 6
          `
          .then((rows) =>
            rows.map((row) => ({
              id: row.id,
              title: row.title,
              excerpt: cleanExcerpt(row.contentMd),
              isInbox: row.isInbox,
              isPinned: row.isPinned,
              project:
                row.projectName && row.projectColor
                  ? { name: row.projectName, color: row.projectColor }
                  : null,
            }))
          )
      : prisma.note
          .findMany({
            where: { workspaceId: ws.id },
            orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
            take: 6,
            select: {
              id: true,
              title: true,
              contentMd: true,
              isInbox: true,
              isPinned: true,
              project: { select: { name: true, color: true } },
            },
          })
          .then((rows) =>
            rows.map((note) => ({
              id: note.id,
              title: note.title,
              excerpt: cleanExcerpt(note.contentMd),
              isInbox: note.isInbox,
              isPinned: note.isPinned,
              project: note.project,
            }))
          );

    const [notes, tasks, projects] = await Promise.all([
      notesPromise,
      prisma.task.findMany({
        where: {
          workspaceId: ws.id,
          ...(query
            ? {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { timeBlock: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: [{ isDone: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
        take: 6,
        select: {
          id: true,
          title: true,
          isDone: true,
          timeBlock: true,
          noteId: true,
          project: { select: { name: true, color: true } },
        },
      }),
      prisma.project.findMany({
        where: {
          workspaceId: ws.id,
          status: "active",
          ...(query
            ? { name: { contains: query, mode: "insensitive" } }
            : {}),
        },
        orderBy: { createdAt: "asc" },
        take: 4,
        select: {
          id: true,
          name: true,
          color: true,
        },
      }),
    ]);

    return NextResponse.json({
      workspaceSlug,
      notes,
      tasks,
      projects,
    });
  } catch (error) {
    console.error("[Kanso] /api/search failed:", error);
    return NextResponse.json(
      { workspaceSlug, notes: [], tasks: [], projects: [] },
      { status: 500 }
    );
  }
}
