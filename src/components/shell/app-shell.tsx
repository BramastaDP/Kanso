"use client";

import { usePathname } from "next/navigation";
import { CommandPalette } from "@/components/shell/command-palette";
import { FocusTimer } from "@/components/shell/focus-timer";
import { MobileBottomNav } from "@/components/shell/mobile-bottom-nav";
import { QuickCaptureBar } from "@/components/shell/quick-capture-bar";
import { ShortcutsModal } from "@/components/shell/shortcuts-modal";
import { Sidebar } from "@/components/shell/sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Standalone full-screen lock page without app chrome
  if (pathname === "/login") {
    return <>{children}</>;
  }

  const isThreePaneRoute =
    pathname === "/inbox" ||
    pathname.startsWith("/inbox/") ||
    pathname === "/notes" ||
    pathname.startsWith("/notes/");

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Sidebar />

      {/* Main Content Area offset by 240px desktop sidebar */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        <QuickCaptureBar />
        <main
          className={
            isThreePaneRoute
              ? "w-full flex-1 pb-16 lg:pb-0"
              : "mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 lg:py-6"
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile PWA Bottom Navigation Bar */}
      <MobileBottomNav />

      {/* Focus Timer Pill (linked to Time Blocks) */}
      <FocusTimer />

      {/* Global Cmd/Ctrl + K Command Palette */}
      <CommandPalette />

      {/* Keyboard Shortcuts Cheat Sheet (?) */}
      <ShortcutsModal />
    </div>
  );
}
