import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BotsNavBadge } from "@/components/bot-profile/attention";
import { ConnectionBanner } from "@/components/layout/connection-banner";
import { SelfHostBanner } from "@/components/layout/self-host-banner";
import { UpdateBanner } from "@/components/layout/update-banner";
import { MovedAppsBanner } from "@/components/moves/moved-apps-notice";
import { MovedBotKeysBanner } from "@/components/moves/moved-bot-keys-notice";
import { useChannelEvents } from "@/lib/channels/use-channel-events";
import { cn } from "@/lib/utils";
import { PresenceStage } from "@/presence/PresenceStage";
import { updatePresenceConfig, usePresenceConfig } from "@/presence/store";

/**
 * Phantasy VTuber Presence frame around OpenBot's workspace.
 * Keeps all OpenBot routes, chat, tools, and approvals intact on the right while
 * docking an Animates.ai-style live 3D VRM / PNGTuber companion stage on the left.
 */
export function PhantasyFrame({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const config = usePresenceConfig();
  useChannelEvents();

  return (
    <div
      className="flex h-svh flex-col overflow-hidden bg-background text-foreground"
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

      {/* Minimal top bar with navigation + Settings link (required by Skin.Frame contract) */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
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
      </header>

      {/* Split Animates.ai-style presence stage + OpenBot workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {config.stageVisible && (
          <aside className="hidden w-72 shrink-0 p-3 md:flex lg:w-80">
            <PresenceStage className="w-full" />
          </aside>
        )}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
