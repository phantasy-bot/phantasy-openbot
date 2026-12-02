import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useNavigate, useParams, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { ChannelAvatar } from "@/components/channels/avatar";
import {
  IconApps,
  IconCheck,
  IconExternalLink,
  IconPlus,
  IconRobot,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconUsers,
  IconX,
} from "@/components/icons";
import { agentListQueryOptions, type AgentProfile } from "@/lib/agents/queries";
import { createChannelMutationOptions, renameChannelMutationOptions } from "@/lib/channels/mutations";
import { channelListQueryOptions, type ChannelSummary } from "@/lib/channels/queries";
import { createGroupMutationOptions } from "@/lib/groups";
import { cn } from "@/lib/utils";

/**
 * Clean GrokBot-inspired left sidebar:
 * - Drag-friendly top strip with circular Search, Group, and + New controls beside macOS traffic lights
 * - Top pinned tile grid for group chats & featured companions
 * - Two-line scrollable companion/chat list
 * - Bottom workspace strip with Phantasy home button + Bots, MCP, Float, Companion & Settings icon buttons
 */
export function CompanionsSidebar({
  className,
  floatingOutside,
  onToggleFloat,
  onOpenPreferences,
}: {
  className?: string;
  floatingOutside?: boolean;
  onToggleFloat?: () => void;
  onOpenPreferences?: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const params = useParams({ strict: false }) as { channelId?: string };
  const activeChannelId = params.channelId;

  const botsQuery = useQuery(agentListQueryOptions());
  const channelsQuery = useInfiniteQuery(channelListQueryOptions());
  const createChannel = useMutation(createChannelMutationOptions(queryClient));
  const createGroup = useMutation(createGroupMutationOptions(queryClient));
  const renameChannel = useMutation(renameChannelMutationOptions(queryClient));

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [groupMode, setGroupMode] = useState(false);
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const bots: AgentProfile[] = botsQuery.data ?? [];
  const channels: ChannelSummary[] = channelsQuery.data ?? [];
  const botById = new Map(bots.map((b) => [b.id, b]));

  const groupChannels = channels.filter((ch) => ch.agentIds.length > 1);
  const directChannels = channels.filter((ch) => ch.agentIds.length <= 1);
  const queryLower = searchQuery.trim().toLowerCase();

  const filteredGroups = queryLower
    ? groupChannels.filter((ch) => {
        const label = (ch.summary || ch.name || "").toLowerCase();
        return label.includes(queryLower);
      })
    : groupChannels;

  const filteredBots = queryLower
    ? bots.filter(
        (b) =>
          b.name.toLowerCase().includes(queryLower) ||
          (b.roleDescription ?? "").toLowerCase().includes(queryLower),
      )
    : bots;

  const toggleBotSelection = (botId: string) => {
    setSelectedBotIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId],
    );
  };

  const resetGroupBuilder = () => {
    setGroupMode(false);
    setSelectedBotIds([]);
    setGroupName("");
    setActionError(null);
  };

  const handleOpenCompanion = async (bot: AgentProfile) => {
    setActionError(null);
    const existing = directChannels.find(
      (ch) => ch.agentIds.length === 1 && ch.agentIds[0] === bot.id,
    );
    if (existing) {
      await navigate({
        to: "/channel/$channelId",
        params: { channelId: existing.id },
      });
      return;
    }
    try {
      const created = await createChannel.mutateAsync([bot.id]);
      await navigate({
        to: "/channel/$channelId",
        params: { channelId: created.id },
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not open chat with companion.",
      );
    }
  };

  const handleCreateGroup = async () => {
    if (selectedBotIds.length < 2) return;
    setActionError(null);
    try {
      const created = await createGroup.mutateAsync(selectedBotIds);
      const customTitle = groupName.trim();
      if (customTitle) {
        await renameChannel
          .mutateAsync({ channelId: created.id, title: customTitle })
          .catch(() => undefined);
      }
      resetGroupBuilder();
      await navigate({
        to: "/group/$channelId",
        params: { channelId: created.id },
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not create group chat.",
      );
    }
  };

  const busy = createChannel.isPending || createGroup.isPending;

  // Featured grid items at top (like GrokBot's pinned grid: groups first, then top companions)
  const pinnedTiles: Array<
    | { kind: "group"; id: string; label: string; agentIds: string[] }
    | { kind: "bot"; id: string; label: string; agentIds: string[]; bot: AgentProfile }
  > = [
    ...filteredGroups.slice(0, 3).map((ch) => ({
      kind: "group" as const,
      id: ch.id,
      label:
        ch.summary ||
        ch.name ||
        ch.agentIds.map((id) => botById.get(id)?.name ?? id).join(", "),
      agentIds: ch.agentIds,
    })),
    ...filteredBots.slice(0, Math.max(0, 4 - Math.min(filteredGroups.length, 3))).map((b) => ({
      kind: "bot" as const,
      id: b.id,
      label: b.name,
      agentIds: [b.id],
      bot: b,
    })),
  ];

  return (
    <aside
      aria-label="Companions and group chats"
      className={cn(
        "hidden w-64 shrink-0 flex-col border-r border-border/50 bg-sidebar/70 sm:flex",
        className,
      )}
    >
      {/* Top Drag Strip + Circular Action Buttons (traffic lights sit on left in macOS overlay title bar) */}
      <div
        className="flex h-12 shrink-0 items-center justify-end gap-1.5 pr-3 pl-20"
        data-tauri-drag-region=""
      >
        <button
          type="button"
          onClick={() => setSearchOpen((prev) => !prev)}
          title="Search companions and chats"
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full border border-border/60 transition-colors",
            searchOpen
              ? "bg-muted text-foreground"
              : "bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <IconSearch className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setGroupMode((prev) => !prev);
            setActionError(null);
          }}
          title="Create multi-companion group chat"
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full border border-border/60 transition-colors",
            groupMode
              ? "border-primary/50 bg-primary/15 text-primary"
              : "bg-background/40 text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {groupMode ? <IconX className="size-3.5" /> : <IconUsers className="size-3.5" />}
        </button>
        <Link
          to="/bots"
          title="New companion"
          className="inline-flex size-7 items-center justify-center rounded-full border border-border/60 bg-background/40 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <IconPlus className="size-3.5" />
        </Link>
      </div>

      {/* Expandable Search Input */}
      {searchOpen && (
        <div className="px-3 pb-2">
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter companions & groups..."
            className="w-full rounded-lg border border-border/70 bg-background/80 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      )}

      {/* Multi-Companion Group Chat Builder */}
      {groupMode && (
        <div className="mx-3 mb-2 space-y-2 rounded-xl border border-border/70 bg-card/80 p-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-foreground">
            <span>New Group Chat</span>
            <span className="text-muted-foreground">
              {selectedBotIds.length} picked
            </span>
          </div>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group name (optional)"
            className="w-full rounded-md border border-border/70 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <button
            type="button"
            disabled={selectedBotIds.length < 2 || busy}
            onClick={() => void handleCreateGroup()}
            className="w-full rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {createGroup.isPending
              ? "Creating..."
              : `Start Group (${selectedBotIds.length})`}
          </button>
        </div>
      )}

      {actionError && (
        <div className="mx-3 mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
          {actionError}
        </div>
      )}

      {/* Scrollable Roster */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 py-1">
        {/* Top Pinned Tile Grid (GrokBot style) */}
        {!groupMode && !searchOpen && pinnedTiles.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5 px-0.5 pt-1 pb-2">
            {pinnedTiles.map((tile) => {
              const isActive =
                tile.kind === "group"
                  ? activeChannelId === tile.id ||
                    Boolean(
                      matchRoute({
                        to: "/group/$channelId",
                        params: { channelId: tile.id },
                      }),
                    )
                  : directChannels.some(
                      (ch) =>
                        ch.id === activeChannelId &&
                        ch.agentIds.length === 1 &&
                        ch.agentIds[0] === tile.id,
                    );

              return tile.kind === "group" ? (
                <Link
                  key={`tile-group-${tile.id}`}
                  to="/group/$channelId"
                  params={{ channelId: tile.id }}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors",
                    isActive ? "bg-muted/80" : "hover:bg-muted/45",
                  )}
                >
                  <ChannelAvatar participantIds={tile.agentIds} size={40} />
                  <span className="w-full truncate text-center text-[11px] font-medium text-foreground/90">
                    {tile.label}
                  </span>
                </Link>
              ) : (
                <button
                  key={`tile-bot-${tile.id}`}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenCompanion(tile.bot)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors",
                    isActive ? "bg-muted/80" : "hover:bg-muted/45",
                  )}
                >
                  <ChannelAvatar participantIds={[tile.id]} size={40} />
                  <span className="w-full truncate text-center text-[11px] font-medium text-foreground/90">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Group Chats List (when more groups or when filtering) */}
        {filteredGroups.length > 0 && (
          <section className="space-y-0.5">
            {filteredGroups.map((channel) => {
              const isActive =
                activeChannelId === channel.id ||
                Boolean(
                  matchRoute({
                    to: "/group/$channelId",
                    params: { channelId: channel.id },
                  }),
                );
              const memberNames = channel.agentIds
                .map((id) => botById.get(id)?.name ?? id)
                .join(", ");
              const label = channel.summary || channel.name || memberNames || "Group chat";
              const subtitle =
                channel.lastMessage ||
                channel.opening ||
                `${channel.agentIds.length} companions · ${memberNames}`;

              return (
                <Link
                  key={channel.id}
                  to="/group/$channelId"
                  params={{ channelId: channel.id }}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors",
                    isActive
                      ? "bg-muted/80 text-foreground"
                      : "text-foreground/90 hover:bg-muted/45",
                  )}
                >
                  <div className="shrink-0">
                    <ChannelAvatar participantIds={channel.agentIds} size={32} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium leading-tight">
                      {label}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {subtitle}
                    </div>
                  </div>
                  {channel.busy && (
                    <span className="size-1.5 shrink-0 rounded-full bg-blue-500" />
                  )}
                </Link>
              );
            })}
          </section>
        )}

        {/* Companions List */}
        <section className="space-y-0.5">
          {botsQuery.isPending ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              Loading companions...
            </p>
          ) : filteredBots.length === 0 ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">
              No companions match.
            </div>
          ) : (
            filteredBots.map((bot) => {
              const selected = selectedBotIds.includes(bot.id);
              const latestDirect = directChannels.find(
                (ch) => ch.agentIds.length === 1 && ch.agentIds[0] === bot.id,
              );
              const isActiveDirect =
                !groupMode &&
                latestDirect !== undefined &&
                latestDirect.id === activeChannelId;
              const subtitle =
                latestDirect?.lastMessage ||
                latestDirect?.opening ||
                bot.roleDescription ||
                bot.title ||
                "Companion";

              return (
                <button
                  key={bot.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (groupMode) {
                      toggleBotSelection(bot.id);
                    } else {
                      void handleOpenCompanion(bot);
                    }
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors",
                    selected || isActiveDirect
                      ? "bg-muted/80 text-foreground"
                      : "text-foreground/90 hover:bg-muted/45",
                  )}
                >
                  {groupMode && (
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded border text-[10px]",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background",
                      )}
                    >
                      {selected && <IconCheck className="size-3" />}
                    </span>
                  )}
                  <div className="shrink-0">
                    <ChannelAvatar participantIds={[bot.id]} size={32} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium leading-tight">
                      {bot.name}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {subtitle}
                    </div>
                  </div>
                  {latestDirect?.busy && (
                    <span className="size-1.5 shrink-0 rounded-full bg-blue-500" />
                  )}
                </button>
              );
            })
          )}
        </section>
      </div>

      {/* Bottom Workspace & Settings Strip (replaces top header) */}
      <footer className="flex h-12 shrink-0 items-center justify-between gap-1 border-t border-border/50 px-2.5">
        <Link
          to="/"
          className={cn(
            "flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium transition-colors",
            pathname === "/"
              ? "text-foreground"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
          title="Phantasy Home"
        >
          <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-foreground">
            P
          </span>
          <span className="truncate">Phantasy</span>
        </Link>

        <div className="flex items-center gap-0.5">
          <Link
            to="/bots"
            title="Companions & Bots"
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md transition-colors",
              pathname.startsWith("/bots")
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <IconRobot className="size-4" />
          </Link>
          <Link
            to="/connections"
            title="MCP & Connections"
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md transition-colors",
              pathname.startsWith("/connections")
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <IconApps className="size-4" />
          </Link>
          {onToggleFloat && (
            <button
              type="button"
              onClick={onToggleFloat}
              title={
                floatingOutside
                  ? "Dock companion back into window"
                  : "Float companion outside app window"
              }
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-md transition-colors",
                floatingOutside
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <IconExternalLink className="size-4" />
            </button>
          )}
          {onOpenPreferences && (
            <button
              type="button"
              onClick={onOpenPreferences}
              title="Companion VTuber preferences"
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <IconSparkles className="size-4" />
            </button>
          )}
          <Link
            to="/settings"
            title="Settings"
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md transition-colors",
              pathname.startsWith("/settings")
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <IconSettings className="size-4" />
          </Link>
        </div>
      </footer>
    </aside>
  );
}
