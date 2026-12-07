import { InboxTriageWorkspace } from "@/components/notes/inbox-triage-workspace";
import type { WorkspaceNoteLinkOption } from "@/lib/markdown-helpers";
import type { NoteRecord, WorkspaceTaskOption } from "@/lib/note-types";
import { prisma } from "@/lib/prisma";
import { getShellBootstrapData } from "@/lib/workspace-server";

export const dynamic = "force-dynamic";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ noteId?: string }>;
}) {
  const { noteId } = await searchParams;
  const shell = await getShellBootstrapData();
  const active = shell.workspaces[shell.activeSlug];

  let initialNotes: NoteRecord[] = [];
  let availableTasks: WorkspaceTaskOption[] = [];
  let workspaceNoteLinks: WorkspaceNoteLinkOption[] = [];

  if (shell.dbConnected) {
    const [rawNotes, rawTasks, allNoteTitles] = await Promise.all([
      prisma.note.findMany({
        where: { workspaceId: active.id, isInbox: true },
        orderBy: { updatedAt: "desc" },
        include: {
          project: { select: { id: true, name: true, color: true } },
          tasks: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              title: true,
              isDone: true,
              timeBlock: true,
              dueDate: true,
            },
          },
        },
      }),
      prisma.task.findMany({
        where: { workspaceId: active.id, isDone: false },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        select: {
          id: true,
          title: true,
          isDone: true,
          timeBlock: true,
          noteId: true,
        },
      }),
      prisma.note.findMany({
        where: { workspaceId: active.id },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, isInbox: true },
      }),
    ]);

    initialNotes = rawNotes.map((note) => ({
      id: note.id,
      workspaceId: note.workspaceId,
      projectId: note.projectId,
      project: note.project,
      title: note.title,
      contentMd: note.contentMd,
      isInbox: note.isInbox,
      isPinned: note.isPinned,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
      tasks: note.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        isDone: task.isDone,
        timeBlock: task.timeBlock,
        dueDate: task.dueDate ? task.dueDate.toISOString() : null,
      })),
    }));

    availableTasks = rawTasks;
    workspaceNoteLinks = allNoteTitles;
  }

  return (
    <InboxTriageWorkspace
      key={`inbox-${active.slug}`}
      mode="inbox"
      initialNotes={initialNotes}
      availableTasks={availableTasks}
      workspaceNoteLinks={workspaceNoteLinks}
      initialSelectedNoteId={noteId ?? null}
    />
  );
}
