"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Inbox, PlusCircle, Search } from "lucide-react";
import { useWorkspace } from "@/components/workspace/workspace-context";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { activeWorkspace, setCommandOpen, focusQuickCapture } = useWorkspace();

  const isInbox = pathname === "/inbox" || pathname.startsWith("/inbox/");
  const isToday = pathname === "/";

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 backdrop-blur-md lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="grid h-16 grid-cols-4 items-center px-2">
        {/* 1. Capture (Primary Instant Quick Capture action on mobile) */}
        <button
          type="button"
          onClick={focusQuickCapture}
          className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-accent transition-colors active:scale-95"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full border border-accent-border bg-accent-soft">
            <PlusCircle className="h-4.5 w-4.5" />
          </span>
          <span className="text-[10px] font-semibold">Capture</span>
        </button>

        {/* 2. Inbox with live unread badge */}
        <Link
          href="/inbox"
          className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-colors ${
            isInbox ? "text-accent" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span className="relative">
            <Inbox className="h-5 w-5" />
            {activeWorkspace.inboxCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] rounded-full bg-accent px-1 text-center text-[9px] font-bold leading-4 text-white">
                {activeWorkspace.inboxCount > 99
                  ? "99+"
                  : activeWorkspace.inboxCount}
              </span>
            )}
          </span>
          <span className="text-[10px] font-medium">Inbox</span>
        </Link>

        {/* 3. Today */}
        <Link
          href="/"
          className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-colors ${
            isToday ? "text-accent" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <CalendarDays className="h-5 w-5" />
          <span className="text-[10px] font-medium">Today</span>
        </Link>

        {/* 4. Search (Global Command Palette) */}
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-slate-400 transition-colors hover:text-slate-200"
        >
          <Search className="h-5 w-5" />
          <span className="text-[10px] font-medium">Search</span>
        </button>
      </div>
    </nav>
  );
}
