import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  ProjectDetailView,
  type ProjectDetailData,
} from "@/components/projects/project-detail-view";
import { prisma } from "@/lib/prisma";
import { getShellBootstrapData } from "@/lib/workspace-server";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const shell = await getShellBootstrapData();
  const active = shell.workspaces[shell.activeSlug];

  // Strict workspace isolation: only load project if it belongs to the active workspace
  const rawProject = shell.dbConnected
    ? await prisma.project.findFirst({
        where: { id, workspaceId: active.id },
        include: {
          notes: {
            orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
            select: {
              id: true,
              title: true,
              isPinned: true,
              updatedAt: true,
            },
          },
          tasks: {
            orderBy: [{ isDone: "asc" }, { createdAt: "desc" }],
            select: {
              id: true,
              title: true,
              isDone: true,
              timeBlock: true,
            },
          },
        },
      })
    : null;

  if (!rawProject) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface p-8 text-center">
        <p className="text-sm text-slate-300">
          Project not found in the{" "}
          <span className="font-semibold text-accent">{active.name}</span>{" "}
          workspace.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Work and Personal projects are strictly isolated and never cross over.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-slate-200 hover:border-accent-border"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {active.name} Today</span>
        </Link>
      </div>
    );
  }

  const initialProject: ProjectDetailData = {
    id: rawProject.id,
    name: rawProject.name,
    color: rawProject.color,
    status: rawProject.status,
    tasks: rawProject.tasks,
    notes: rawProject.notes.map((note) => ({
      id: note.id,
      title: note.title,
      isPinned: note.isPinned,
      updatedAt: note.updatedAt.toISOString(),
    })),
  };

  return (
    <ProjectDetailView
      key={`project-${rawProject.id}-${active.slug}`}
      initialProject={initialProject}
    />
  );
}
