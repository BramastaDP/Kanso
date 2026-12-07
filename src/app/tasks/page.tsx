import type { DashboardTask } from "@/components/dashboard/today-dashboard";
import { TasksBoard } from "@/components/tasks/tasks-board";
import { prisma } from "@/lib/prisma";
import { getShellBootstrapData } from "@/lib/workspace-server";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const shell = await getShellBootstrapData();
  const active = shell.workspaces[shell.activeSlug];

  let initialTasks: DashboardTask[] = [];

  if (shell.dbConnected) {
    const rawTasks = await prisma.task.findMany({
      where: { workspaceId: active.id },
      orderBy: [{ isDone: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      include: {
        project: { select: { id: true, name: true, color: true } },
        note: { select: { id: true, title: true, isInbox: true } },
      },
    });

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
  }

  return <TasksBoard key={`tasks-${active.slug}`} initialTasks={initialTasks} />;
}
