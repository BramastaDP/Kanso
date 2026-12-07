import {
  TodayDashboard,
  type DashboardNote,
  type DashboardTask,
} from "@/components/dashboard/today-dashboard";
import { prisma } from "@/lib/prisma";
import { getShellBootstrapData } from "@/lib/workspace-server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const shell = await getShellBootstrapData();
  const active = shell.workspaces[shell.activeSlug];

  let initialTasks: DashboardTask[] = [];
  let initialNotes: DashboardNote[] = [];

  if (shell.dbConnected) {
    const [rawTasks, rawNotes] = await Promise.all([
      prisma.task.findMany({
        where: { workspaceId: active.id },
        orderBy: [{ isDone: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
        take: 25,
        include: {
          project: { select: { id: true, name: true, color: true } },
          note: { select: { id: true, title: true, isInbox: true } },
        },
      }),
      prisma.note.findMany({
        where: { workspaceId: active.id },
        orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
        take: 8,
        include: {
          project: { select: { id: true, name: true, color: true } },
          _count: { select: { tasks: true } },
        },
      }),
    ]);

    initialTasks = rawTasks.map((task) => ({
      id: task.id,
      title: task.title,
      dueDate: task.dueDate ? task.dueDate.toISOString() : null,
      timeBlock: task.timeBlock,
      recurrence: task.recurrence,
      isDone: task.isDone,
      project: task.project,
      note: task.note,
    }));

    initialNotes = rawNotes.map((note) => ({
      id: note.id,
      title: note.title,
      contentMd: note.contentMd,
      isInbox: note.isInbox,
      isPinned: note.isPinned,
      updatedAt: note.updatedAt.toISOString(),
      project: note.project,
      taskCount: note._count.tasks,
    }));
  }

  return (
    <TodayDashboard
      key={`today-${active.slug}`}
      initialTasks={initialTasks}
      initialNotes={initialNotes}
      dbConnected={shell.dbConnected}
    />
  );
}
