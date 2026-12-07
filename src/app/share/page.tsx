"use client";

import { Suspense, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckSquare, FileText, Inbox, Loader2, Share2 } from "lucide-react";
import { quickCaptureAction } from "@/app/actions/workspace";
import { useWorkspace } from "@/components/workspace/workspace-context";
import type { WorkspaceSlug } from "@/lib/workspace";

function ShareCaptureForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeSlug, workspaces, incrementInboxCount, incrementTaskCount } =
    useWorkspace();

  const sharedTitle = searchParams.get("title") ?? "";
  const sharedText = searchParams.get("text") ?? "";
  const sharedUrl = searchParams.get("url") ?? "";

  const initialTitle =
    sharedTitle.trim() ||
    sharedText.trim().slice(0, 80) ||
    sharedUrl.trim() ||
    "Shared item";
  const initialBody = [sharedText.trim(), sharedUrl.trim()]
    .filter(Boolean)
    .join("\n\n");

  const [type, setType] = useState<"note" | "task">("note");
  const [targetSlug, setTargetSlug] = useState<WorkspaceSlug>(activeSlug);
  const [title, setTitle] = useState(initialTitle);
  const [contentMd, setContentMd] = useState(initialBody);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setError(null);

    startTransition(async () => {
      const result = await quickCaptureAction({
        type,
        workspaceSlug: targetSlug,
        title: title.trim(),
        contentMd: type === "note" ? contentMd : undefined,
        dueToday: true,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (result.type === "note") {
        incrementInboxCount(result.workspaceSlug);
        router.replace(`/inbox?noteId=${result.id}`);
      } else {
        incrementTaskCount(result.workspaceSlug);
        router.replace("/");
      }
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-xl py-4">
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-accent" />
            <h1 className="text-base font-semibold text-slate-100">
              Share to Kanso
            </h1>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas p-0.5 text-xs">
            {(["work", "personal"] as const).map((slug) => {
              const ws = workspaces[slug];
              const active = targetSlug === slug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => setTargetSlug(slug)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    active
                      ? "bg-surface text-slate-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: ws.themeColor }}
                  />
                  {ws.name}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setType("note")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                type === "note"
                  ? "border-accent-border bg-accent-soft text-accent"
                  : "border-border-subtle bg-canvas text-slate-400"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Save as Inbox Note
            </button>
            <button
              type="button"
              onClick={() => setType("task")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                type === "task"
                  ? "border-accent-border bg-accent-soft text-accent"
                  : "border-border-subtle bg-canvas text-slate-400"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Save as Task
            </button>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title..."
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-slate-100 focus:border-accent-border focus:outline-none"
          />

          {type === "note" && (
            <textarea
              rows={5}
              value={contentMd}
              onChange={(e) => setContentMd(e.target.value)}
              placeholder="Markdown content..."
              className="w-full resize-none rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-mono text-xs leading-6 text-slate-200 focus:border-accent-border focus:outline-none"
            />
          )}

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending || !title.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium text-white transition-all hover:brightness-110 disabled:opacity-45"
            style={{ backgroundColor: workspaces[targetSlug].themeColor }}
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Inbox className="h-4 w-4" />
            )}
            <span>
              Save to {workspaces[targetSlug].name}{" "}
              {type === "note" ? "Inbox" : "Tasks"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading...</div>}>
      <ShareCaptureForm />
    </Suspense>
  );
}
