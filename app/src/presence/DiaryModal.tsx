import { useAgent } from "@copilotkit/react-core/v2";
import { useActiveBotHolder } from "@/lib/copilot/active-bot";
import { usePresenceConfig } from "./store";
import { daysTogether } from "./types";

const WEEK_DAYS = ["S", "M", "T", "W", "T", "F", "S"];

export function DiaryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const config = usePresenceConfig();
  const activeBot = useActiveBotHolder();
  const { agent } = useAgent({ agentId: activeBot.current || "default" });

  if (!open) return null;

  const todayIdx = new Date().getDay();
  const messageCount = agent.messages?.length ?? 0;
  const lastAssistant = [...(agent.messages ?? [])]
    .reverse()
    .find((m) => m.role === "assistant" && typeof m.content === "string");
  const summaryText =
    typeof lastAssistant?.content === "string" && lastAssistant.content.trim()
      ? lastAssistant.content.trim().slice(0, 220)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative grid w-full max-w-2xl grid-cols-1 overflow-hidden rounded-2xl border border-white/12 bg-zinc-950/95 text-zinc-100 shadow-2xl md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle ambient corner glow matching Animates.ai */}
        <div className="pointer-events-none absolute -right-16 -bottom-16 size-56 rounded-full bg-amber-500/15 blur-3xl" />

        {/* Left pane: Portrait & streaks */}
        <div className="flex flex-col justify-between border-b border-white/10 p-6 md:border-r md:border-b-0">
          <div className="flex flex-col items-center">
            <img
              src="/presence/rally/frames/rally-tubetop-eyes-open-mouth-closed.png"
              alt={config.companionName}
              className="h-44 w-auto object-contain"
            />
          </div>

          <div className="mt-4 space-y-3">
            <h2 className="text-2xl font-bold tracking-tight">
              {config.companionName}
            </h2>
            <div className="flex items-center gap-6 pt-1">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold">
                  {daysTogether(config.firstMetDate)}
                </span>
                <span className="text-xs leading-tight text-zinc-400">
                  days
                  <br />
                  together
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-amber-400">
                  {config.streakDays}
                </span>
                <span className="text-xs leading-tight text-zinc-400">
                  days
                  <br />
                  streak
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right pane: Weekly strip & today's entry */}
        <div className="flex flex-col justify-between p-6">
          <div className="flex items-center justify-between gap-2">
            {WEEK_DAYS.map((day, idx) => {
              const isToday = idx === todayIdx;
              return (
                <div
                  key={`${day}-${idx}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="text-[10px] font-medium text-zinc-500">
                    {isToday ? "TODAY" : day}
                  </span>
                  <span
                    className={
                      isToday
                        ? "flex size-7 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white"
                        : "flex size-7 items-center justify-center text-xs text-zinc-500"
                    }
                  >
                    {idx + 1}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="my-10 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Today
            </p>
            {summaryText && messageCount >= 2 ? (
              <p className="mt-2 text-sm leading-relaxed text-zinc-200">
                {summaryText}
              </p>
            ) : (
              <p className="mt-2 text-sm font-medium text-zinc-300">
                Chat more today to reveal a new diary entry
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/20"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
