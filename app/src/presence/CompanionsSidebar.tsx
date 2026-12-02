import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { ChannelAvatar } from "@/components/channels/avatar";
import { IconCheck, IconPlus, IconUsers, IconX } from "@/components/icons";
import { agentListQueryOptions, type AgentProfile } from "@/lib/agents/queries";
import { createChannelMutationOptions, renameChannelMutationOptions } from "@/lib/channels/mutations";
import { channelListQueryOptions, type ChannelSummary } from "@/lib/channels/queries";
import { createGroupMutationOptions } from "@/lib/groups";
import { cn } from "@/lib/utils";

/**
 * Left companion & group chat sidebar for Phantasy workspace mode.
 * Lists all companions, lets users group 2+ companions into multi-companion group chats
 * (GrokBot-style), and provides quick switching between 1-on-1 chats and group threads.
 */
export function CompanionsSidebar({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const params = useParams({ strict: false }) as { channelId?: string };
  const activeChannelId = params.channelId;

  const botsQuery = useQuery(agentListQueryOptions());
  const channelsQuery = useInfiniteQuery(channelListQueryOptions());
  const createChannel = useMutation(createChannelMutationOptions(queryClient));
  const createGroup = useMutation(createGroupMutationOptions(queryClient));
  const renameChannel = useMutation(renameChannelMutationOptions(queryClient));

  const [groupMode, setGroupMode] = useState(false);
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const bots: AgentProfile[] = botsQuery.data ?? [];
  const channels: ChannelSummary[] = channelsQuery.data ?? [];
  const groupChannels = channels.filter((ch) => ch.agentIds.length > 1);
  const directChannels = channels.filter((ch) => ch.agentIds.length <= 1);
  const botById = new Map(bots.map((b) => [b.id, b]));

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

  return (
    <aside
      aria-label="Companions and group chats"
      className={cn(
        "hidden w-64 shrink-0 flex-col border-r border-border/70 bg-card/30 sm:flex",
        className,
      )}
    >
      {/* Top Action Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Companions
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setGroupMode((prev) => !prev);
              setActionError(null);
            }}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors",
              groupMode
                ? "border-primary/40 bg-primary/15 text-primary"
                : "border-border/80 bg-background/70 text-foreground hover:bg-muted",
            )}
            title="Select 2 or more companions for a group chat"
          >
            {groupMode ? <IconX className="size-3" /> : <IconUsers className="size-3" />}
            {groupMode ? "Cancel" : "Group"}
          </button>
          <Link
            to="/bots"
            className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-background/70 px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            title="Manage or add companions"
          >
            <IconPlus className="size-3" />
            New
          </Link>
        </div>
      </div>

      {/* Group Chat Builder Bar */}
      {groupMode && (
        <div className="space-y-2 border-b border-border/60 bg-muted/40 px-3 py-2.5">
          <p className="text-xs font-medium text-foreground">
            Pick 2+ companions ({selectedBotIds.length} selected)
          </p>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group name (optional)"
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            disabled={selectedBotIds.length < 2 || busy}
            onClick={() => void handleCreateGroup()}
            className="w-full rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {createGroup.isPending
              ? "Creating group..."
              : `Create Group (${selectedBotIds.length})`}
          </button>
        </div>
      )}

      {actionError && (
        <div className="border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {actionError}
        </div>
      )}

      {/* Scrollable Roster */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
        {/* Companion Roster */}
        <section>
          {botsQuery.isPending ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              Loading companions...
            </p>
          ) : bots.length === 0 ? (
            <div className="px-2 py-1 text-xs text-muted-foreground">
              No companions yet.{" "}
              <Link to="/bots" className="text-primary underline">
                Create one
              </Link>
            </div>
          ) : (
            <ul className="space-y-1">
              {bots.map((bot) => {
                const selected = selectedBotIds.includes(bot.id);
                const isActiveDirect =
                  !groupMode &&
                  directChannels.some(
                    (ch) =>
                      ch.id === activeChannelId &&
                      ch.agentIds.length === 1 &&
                      ch.agentIds[0] === bot.id,
                  );

                return (
                  <li key={bot.id}>
                    <button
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
                        "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                        selected || isActiveDirect
                          ? "bg-primary/12 text-foreground ring-1 ring-primary/30"
                          : "text-foreground/90 hover:bg-muted/70",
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
                        <ChannelAvatar participantIds={[bot.id]} size={26} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {bot.name}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {bot.roleDescription || bot.title || "Companion"}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Group Chats Section */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Group Chats
            </span>
            {groupChannels.length > 0 && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {groupChannels.length}
              </span>
            )}
          </div>
          {groupChannels.length === 0 ? (
            <button
              type="button"
              onClick={() => setGroupMode(true)}
              className="w-full rounded-lg border border-dashed border-border/80 px-2.5 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              + Group companions together
            </button>
          ) : (
            <ul className="space-y-1">
              {groupChannels.map((channel) => {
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
                const label =
                  channel.summary || channel.name || memberNames || "Group chat";

                return (
                  <li key={channel.id}>
                    <Link
                      to="/group/$channelId"
                      params={{ channelId: channel.id }}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors",
                        isActive
                          ? "bg-primary/12 text-foreground ring-1 ring-primary/30"
                          : "text-foreground/90 hover:bg-muted/70",
                      )}
                    >
                      <div className="shrink-0">
                        <ChannelAvatar participantIds={channel.agentIds} size={26} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">{label}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {channel.agentIds.length} companions
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Direct Conversations */}
        {directChannels.length > 0 && (
          <section>
            <div className="mb-1.5 px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Recent Chats
            </div>
            <ul className="space-y-1">
              {directChannels.slice(0, 12).map((channel) => {
                const isActive = activeChannelId === channel.id;
                const botName =
                  botById.get(channel.agentIds[0] ?? "")?.name ?? "Companion";
                const label =
                  channel.summary ||
                  channel.opening ||
                  channel.name ||
                  `Chat with ${botName}`;

                return (
                  <li key={channel.id}>
                    <Link
                      to="/channel/$channelId"
                      params={{ channelId: channel.id }}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors",
                        isActive
                          ? "bg-primary/12 text-foreground ring-1 ring-primary/30"
                          : "text-foreground/90 hover:bg-muted/70",
                      )}
                    >
                      <div className="shrink-0">
                        <ChannelAvatar participantIds={channel.agentIds} size={22} />
                      </div>
                      <span className="min-w-0 flex-1 truncate text-xs">
                        {label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </aside>
  );
}
