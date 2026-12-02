import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { isTauriDesktop, openFloatingCompanion } from "./desktop-bridge";
import { updatePresenceConfig, usePresenceConfig } from "./store";
import type { PresenceViewMode } from "./types";

const VIEW_MODES: Array<{
  id: PresenceViewMode;
  label: string;
  shortcut: string;
}> = [
  { id: "workspace", label: "Workspace", shortcut: "⌃⇧1" },
  { id: "scene", label: "Scene", shortcut: "⌃⇧2" },
  { id: "overlay", label: "Overlay", shortcut: "⌃⇧3" },
  { id: "portrait", label: "Portrait", shortcut: "⌃⇧4" },
];

export function CompanionMenu({
  open,
  onClose,
  onFocusAsk,
  onOpenDiary,
  onOpenPreferences,
  onPickVrm,
}: {
  open: boolean;
  onClose: () => void;
  onFocusAsk: () => void;
  onOpenDiary: () => void;
  onOpenPreferences: () => void;
  onPickVrm: () => void;
}) {
  const config = usePresenceConfig();
  if (!open) return null;

  return (
    <div
      className="w-64 rounded-2xl border border-white/12 bg-zinc-900/90 p-2 text-zinc-100 shadow-2xl backdrop-blur-2xl"
      data-companion-menu=""
    >
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-1.5">
        <div className="flex items-center gap-2">
          <img
            src="/presence/rally/frames/rally-tubetop-eyes-open-mouth-closed.png"
            alt={config.companionName}
            className="size-6 rounded-full border border-white/15 object-cover object-top"
          />
          <span className="text-sm font-medium">{config.companionName}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPreferences();
            }}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            title="Preferences & Open Source Options"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              updatePresenceConfig({ stageVisible: false });
              onClose();
            }}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            title="Hide Avatar"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" />
            </svg>
          </button>
        </div>
      </div>

      <div className="my-1 border-t border-white/10" />

      {/* Primary actions */}
      <div className="space-y-0.5 text-xs">
        <button
          type="button"
          onClick={() => {
            onClose();
            onFocusAsk();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
        >
          <span>Ask</span>
          <span className="text-[11px] text-zinc-400">
            {config.pushToTalkKey}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onPickVrm();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
        >
          <span>Load .vrm Avatar</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">
            {config.renderer === "vrm" ? "3D" : "2D"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenDiary();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
        >
          <span>Diary & Streak</span>
          <span className="text-[11px] text-zinc-400">
            {config.streakDays}d
          </span>
        </button>

        <Link
          to="/connections"
          onClick={onClose}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-white/10"
        >
          <span className="flex items-center gap-1.5">
            MCP & Connectors
            <span className="rounded-full bg-lime-400 px-1.5 py-0.2 text-[9px] font-bold text-zinc-950">
              open
            </span>
          </span>
          <span className="text-zinc-400">↗</span>
        </Link>
      </div>

      <div className="my-1.5 border-t border-white/10" />

      {/* View Modes */}
      <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
        View Mode
      </div>
      <div className="space-y-0.5 text-xs">
        {VIEW_MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            onClick={() => {
              updatePresenceConfig({ viewMode: mode.id, stageVisible: true });
              onClose();
            }}
            className={cn(
              "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors",
              config.viewMode === mode.id
                ? "bg-white/15 font-medium text-white"
                : "text-zinc-300 hover:bg-white/10",
            )}
          >
            <span>{mode.label}</span>
            <span className="text-[10px] text-zinc-400">{mode.shortcut}</span>
          </button>
        ))}
        {isTauriDesktop() && (
          <button
            type="button"
            onClick={() => {
              void openFloatingCompanion();
              onClose();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-zinc-200 transition-colors hover:bg-white/10"
          >
            <span>Float Outside App</span>
            <span className="text-[10px] text-lime-300">Desktop</span>
          </button>
        )}
      </div>

      <div className="my-1.5 border-t border-white/10" />

      {/* Bottom quick toggles */}
      <div className="grid grid-cols-4 gap-1 pt-0.5">
        <button
          type="button"
          onClick={() =>
            updatePresenceConfig((prev) => ({
              ...prev,
              voiceEnabled: !prev.voiceEnabled,
            }))
          }
          className={cn(
            "flex items-center justify-center rounded-lg py-1.5 text-xs transition-colors",
            config.voiceEnabled
              ? "bg-white text-zinc-950"
              : "bg-white/5 text-zinc-300 hover:bg-white/10",
          )}
          title="Toggle Voice TTS"
        >
          🔊
        </button>
        <button
          type="button"
          onClick={() =>
            updatePresenceConfig((prev) => ({
              ...prev,
              micEnabled: !prev.micEnabled,
            }))
          }
          className={cn(
            "flex items-center justify-center rounded-lg py-1.5 text-xs transition-colors",
            config.micEnabled
              ? "bg-white text-zinc-950"
              : "bg-white/5 text-zinc-300 hover:bg-white/10",
          )}
          title="Toggle Mic"
        >
          🎙️
        </button>
        <button
          type="button"
          onClick={() =>
            updatePresenceConfig((prev) => ({
              ...prev,
              outfit: prev.outfit === "tubetop" ? "tshirt" : "tubetop",
            }))
          }
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
          title="Switch Outfit"
        >
          👕
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPreferences();
          }}
          className="flex items-center justify-center rounded-lg bg-white/5 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
          title="Settings"
        >
          ⚙️
        </button>
      </div>
    </div>
  );
}
