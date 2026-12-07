"use client";

import { Keyboard, X } from "lucide-react";
import { useWorkspace } from "@/components/workspace/workspace-context";

const SHORTCUT_GROUPS = [
  {
    title: "Workspaces & Search",
    items: [
      { keys: ["Alt", "1"], desc: "Switch to Work workspace" },
      { keys: ["Alt", "2"], desc: "Switch to Personal workspace" },
      { keys: ["⌘", "K"], desc: "Open Global Command Palette" },
      { keys: ["?"], desc: "Toggle Keyboard Shortcuts" },
    ],
  },
  {
    title: "Linear-Style Navigation",
    items: [
      { keys: ["C"], desc: "Focus Quick Capture bar" },
      { keys: ["G", "I"], desc: "Go to Inbox" },
      { keys: ["G", "T"], desc: "Go to Today Dashboard" },
      { keys: ["G", "N"], desc: "Go to All Notes" },
      { keys: ["G", "K"], desc: "Go to Tasks" },
    ],
  },
  {
    title: "Inbox & Markdown Editor",
    items: [
      { keys: ["J", "/", "K"], desc: "Next / Previous note in list" },
      { keys: ["⌘", "Enter"], desc: "Submit Quick Capture" },
      { keys: ["⌘", "S"], desc: "Save Markdown note immediately" },
      { keys: ["/"], desc: "Slash commands inside editor" },
      { keys: ["[["], desc: "Insert Wiki-Link to workspace note" },
    ],
  },
];

export function ShortcutsModal() {
  const { isShortcutsOpen, setShortcutsOpen } = useWorkspace();

  if (!isShortcutsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={() => setShortcutsOpen(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-slate-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="rounded p-1 text-slate-400 hover:bg-surface-hover hover:text-slate-100"
            aria-label="Close shortcuts"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-300">{item.desc}</span>
                    <div className="flex items-center gap-1">
                      {item.keys.map((k, idx) => (
                        <kbd
                          key={`${item.desc}-${idx}`}
                          className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-slate-200"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
