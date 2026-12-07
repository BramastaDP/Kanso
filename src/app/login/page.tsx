"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!passcode.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });

      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "Authentication failed.");
        setIsSubmitting(false);
        return;
      }

      const safeNext = nextPath.startsWith("/") ? nextPath : "/";
      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Network error while unlocking Kanso.");
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border-subtle bg-canvas">
            <div className="flex items-center -space-x-1">
              <span className="h-3.5 w-3.5 rounded-full bg-blue-500" />
              <span className="h-3.5 w-3.5 rounded-full bg-emerald-500" />
            </div>
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-slate-100">
            Unlock Kanso
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Private Personal OS — enter your passcode to continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 focus-within:border-accent-border">
            <Lock className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type={showPasscode ? "text" : "password"}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode..."
              autoFocus
              autoComplete="current-password"
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPasscode((prev) => !prev)}
              className="text-slate-500 hover:text-slate-300"
              aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
            >
              {showPasscode ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !passcode.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-2.5 text-sm font-medium text-white transition-all hover:brightness-110 disabled:opacity-45"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            <span>{isSubmitting ? "Unlocking..." : "Unlock Workspace"}</span>
          </button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <LoginForm />
    </Suspense>
  );
}
