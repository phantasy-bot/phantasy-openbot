import { Link, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BotsNavBadge } from "@/components/bot-profile/attention";
import { ConnectionBanner } from "@/components/layout/connection-banner";
import { SelfHostBanner } from "@/components/layout/self-host-banner";
import { UpdateBanner } from "@/components/layout/update-banner";
import { MovedAppsBanner } from "@/components/moves/moved-apps-notice";
import { MovedBotKeysBanner } from "@/components/moves/moved-bot-keys-notice";
import { useChannelEvents } from "@/lib/channels/use-channel-events";
import { cn } from "@/lib/utils";
import { CompanionMenu } from "@/presence/CompanionMenu";
import { CompanionPreferencesModal } from "@/presence/CompanionPreferencesModal";
import { CompanionsSidebar } from "@/presence/CompanionsSidebar";
import { DiaryModal } from "@/presence/DiaryModal";
import { FloatingAskBar } from "@/presence/FloatingAskBar";
import { PresenceStage } from "@/presence/PresenceStage";
import { updatePresenceConfig, usePresenceConfig } from "@/presence/store";

/**
 * Phantasy VTuber Presence frame around OpenBot's workspace.
 * Supports 4 Animates.ai-inspired view modes:
 * - workspace: minimalist companion stage docked beside OpenBot's full UI
 * - scene: full-bleed ambient companion stage + floating Ask bar
 * - overlay: workspace underneath with a floating corner companion + Ask bar
 * - portrait: centered 9:16 companion card
 */
export function PhantasyFrame({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const config = usePresenceConfig();
  useChannelEvents();

  const [menuOpen, setMenuOpen] = useState(false);
  const [diaryOpen, setDiaryOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const askInputRef = useRef<HTMLInputElement | null>(null);
  const vrmInputRef = useRef<HTMLInputElement | null>(null);

  // Keyboard shortcuts for view modes: Ctrl+Shift+1..4
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.shiftKey) return;
      if (e.key === "1" || e.code === "Digit1") {
        updatePresenceConfig({ viewMode: "workspace", stageVisible: true });
      } else if (e.key === "2" || e.code === "Digit2") {
        updatePresenceConfig({ viewMode: "scene", stageVisible: true });
      } else if (e.key === "3" || e.code === "Digit3") {
        updatePresenceConfig({ viewMode: "overlay", stageVisible: true });
      } else if (e.key === "4" || e.code === "Digit4") {
        updatePresenceConfig({ viewMode: "portrait", stageVisible: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const sharedOverlays = (
    <>
      <DiaryModal open={diaryOpen} onClose={() => setDiaryOpen(false)} />
      <CompanionPreferencesModal
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        onPickVrm={() => vrmInputRef.current?.click()}
      />
    </>
  );

  // Scene & Portrait modes: full-bleed minimalist Animates.ai experience
  if (config.viewMode === "scene" || config.viewMode === "portrait") {
    return (
      <div
        className="relative flex h-svh flex-col overflow-hidden bg-zinc-950 text-zinc-100"
        data-desktop-drag=""
        data-phantasy-frame=""
      >
        <div hidden>
          <BotsNavBadge />
        </div>

        {/* Subtle ambient corner glow */}
        <div className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-amber-500/10 blur-3xl" />

        {/* Minimal top-left back to workspace */}
        <div className="absolute top-3 left-4 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => updatePresenceConfig({ viewMode: "workspace" })}
            className="rounded-full border border-white/10 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300 backdrop-blur-md hover:bg-zinc-800 hover:text-white"
          >
            ← Workspace
          </button>
          <Link
            to="/settings"
            className="rounded-full border border-white/10 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-400 backdrop-blur-md hover:text-white"
          >
            Settings
          </Link>
        </div>

        {/* Stage */}
        <div className="flex min-h-0 flex-1 items-center justify-center p-6 pb-24">
          <div
            className={cn(
              "relative h-full w-full",
              config.viewMode === "portrait"
                ? "max-w-xs rounded-3xl border border-white/10 bg-zinc-900/50 p-4 shadow-2xl"
                : "max-w-lg",
            )}
          >
            <PresenceStage
              minimal
              fileInputRef={vrmInputRef}
              onAvatarClick={() => setMenuOpen((o) => !o)}
              className="h-full w-full"
            />
            {menuOpen && (
              <div className="absolute right-0 bottom-12 z-30">
                <CompanionMenu
                  open={menuOpen}
                  onClose={() => setMenuOpen(false)}
                  onFocusAsk={() => askInputRef.current?.focus()}
                  onOpenDiary={() => setDiaryOpen(true)}
                  onOpenPreferences={() => setPrefsOpen(true)}
                  onPickVrm={() => vrmInputRef.current?.click()}
                />
              </div>
            )}
          </div>
        </div>

        {/* Centered floating Ask bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-4">
          <div className="pointer-events-auto w-full max-w-md">
            <FloatingAskBar
              inputRef={askInputRef}
              onOpenMenu={() => setMenuOpen((o) => !o)}
            />
          </div>
        </div>

        {sharedOverlays}
      </div>
    );
  }

  return (
    <div
      className="relative flex h-svh flex-col overflow-hidden bg-background text-foreground"
      data-desktop-drag=""
      data-phantasy-frame=""
    >
      <div hidden>
        <BotsNavBadge />
      </div>
      <ConnectionBanner />
      <MovedAppsBanner />
      <MovedBotKeysBanner />
      <UpdateBanner />
      <SelfHostBanner />

      {/* Minimalist top bar */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-border/70 px-4">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="text-sm font-semibold tracking-tight text-foreground"
          >
            Phantasy
          </Link>
          <nav className="flex items-center gap-1 text-xs">
            <Link
              to="/"
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                pathname === "/"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Chat
            </Link>
            <Link
              to="/bots"
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                pathname.startsWith("/bots")
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Bots
            </Link>
            <Link
              to="/connections"
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                pathname.startsWith("/connections")
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              MCP
            </Link>
            <Link
              to="/settings"
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                pathname.startsWith("/settings")
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Settings
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDiaryOpen(true)}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Diary
          </button>
          <button
            type="button"
            onClick={() => setPrefsOpen(true)}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Companion
          </button>
          <button
            type="button"
            onClick={() =>
              updatePresenceConfig((prev) => ({
                ...prev,
                stageVisible: !prev.stageVisible,
              }))
            }
            className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
          >
            {config.stageVisible ? "Hide Avatar" : "Show Avatar"}
          </button>
        </div>
      </header>

      {/* Left Companions Sidebar + Workspace + Docked (right column) or Floating Overlay Stage */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {config.viewMode === "workspace" && <CompanionsSidebar />}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {children}
        </main>

        {config.stageVisible && config.viewMode === "workspace" && (
          <aside className="relative hidden w-72 shrink-0 p-3 md:flex lg:w-80">
            <PresenceStage
              fileInputRef={vrmInputRef}
              onAvatarClick={() => setMenuOpen((o) => !o)}
              className="w-full"
            />
            {menuOpen && (
              <div className="absolute right-4 bottom-4 z-30">
                <CompanionMenu
                  open={menuOpen}
                  onClose={() => setMenuOpen(false)}
                  onFocusAsk={() => askInputRef.current?.focus()}
                  onOpenDiary={() => setDiaryOpen(true)}
                  onOpenPreferences={() => setPrefsOpen(true)}
                  onPickVrm={() => vrmInputRef.current?.click()}
                />
              </div>
            )}
          </aside>
        )}

        {/* Overlay mode: floating bottom-right character + centered Ask bar */}
        {config.stageVisible && config.viewMode === "overlay" && (
          <>
            <div className="pointer-events-none fixed right-6 bottom-6 z-30 h-80 w-52">
              <div className="pointer-events-auto h-full w-full">
                <PresenceStage
                  minimal
                  fileInputRef={vrmInputRef}
                  onAvatarClick={() => setMenuOpen((o) => !o)}
                  className="h-full w-full"
                />
              </div>
              {menuOpen && (
                <div className="pointer-events-auto absolute right-0 bottom-12 z-40">
                  <CompanionMenu
                    open={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    onFocusAsk={() => askInputRef.current?.focus()}
                    onOpenDiary={() => setDiaryOpen(true)}
                    onOpenPreferences={() => setPrefsOpen(true)}
                    onPickVrm={() => vrmInputRef.current?.click()}
                  />
                </div>
              )}
            </div>
            <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
              <div className="pointer-events-auto w-full max-w-md">
                <FloatingAskBar
                  inputRef={askInputRef}
                  onOpenMenu={() => setMenuOpen((o) => !o)}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {sharedOverlays}
    </div>
  );
}
