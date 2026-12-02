import { useAgent } from "@copilotkit/react-core/v2";
import { type FormEvent, useRef, useState } from "react";
import { useActiveBotHolder } from "@/lib/copilot/active-bot";
import { cn } from "@/lib/utils";
import { updatePresenceConfig, usePresenceConfig } from "./store";

export function FloatingAskBar({
  inputRef: externalRef,
  onOpenMenu,
  className,
}: {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onOpenMenu?: () => void;
  className?: string;
}) {
  const config = usePresenceConfig();
  const activeBot = useActiveBotHolder();
  const { agent } = useAgent({ agentId: activeBot.current || "default" });
  const [text, setText] = useState("");
  const internalRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalRef ?? internalRef;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || agent.isRunning) return;
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
    });
    agent.runAgent().catch(() => undefined);
    setText("");
  };

  return (
    <form
      onSubmit={submit}
      className={cn(
        "flex w-full max-w-md items-center gap-2.5 rounded-full border border-white/15 bg-zinc-900/75 px-2.5 py-1.5 text-white shadow-2xl backdrop-blur-xl transition-all focus-within:border-white/30 focus-within:bg-zinc-900/90",
        className,
      )}
    >
      <button
        type="button"
        onClick={onOpenMenu}
        className="relative size-7 shrink-0 overflow-hidden rounded-full border border-white/15 bg-zinc-800 transition-transform hover:scale-105"
        title={`${config.companionName} menu`}
      >
        <img
          src="/presence/rally/frames/rally-tubetop-eyes-open-mouth-closed.png"
          alt={config.companionName}
          className="h-full w-full object-cover object-top"
        />
      </button>

      <button
        type="button"
        onClick={onOpenMenu}
        className="flex size-5 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
        title="Companion options"
      >
        +
      </button>

      <input
        ref={inputRef}
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          agent.isRunning
            ? `${config.companionName} is thinking...`
            : `Ask ${config.companionName}`
        }
        disabled={Boolean(agent.isRunning)}
        className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-zinc-400 focus:outline-none"
      />

      <button
        type="button"
        onClick={() =>
          updatePresenceConfig((prev) => ({
            ...prev,
            voiceEnabled: !prev.voiceEnabled,
          }))
        }
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs transition-colors",
          config.voiceEnabled
            ? "bg-white text-zinc-950"
            : "text-zinc-400 hover:bg-white/10 hover:text-white",
        )}
        title={config.voiceEnabled ? "Voice On" : "Voice Off"}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
        </svg>
      </button>
    </form>
  );
}
