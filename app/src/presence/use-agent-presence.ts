import { UseAgentUpdate, useAgent } from "@copilotkit/react-core/v2";
import { useEffect, useRef, useState } from "react";
import { useActiveBotHolder } from "@/lib/copilot/active-bot";
import {
  mapAgentStatusToExpression,
  type PresenceExpression,
} from "./types";

export type AgentPresenceState = {
  expression: PresenceExpression;
  talking: boolean;
  blink: boolean;
  lipSyncFrame: number;
  isRunning: boolean;
};

/**
 * Bridges OpenBot's active AG-UI / CopilotKit agent status and messages into live
 * VTuber presence state (expression, blinking, lip-sync, and optional Web Speech TTS).
 */
export function useAgentPresence(options: {
  voiceEnabled: boolean;
}): AgentPresenceState {
  const activeBot = useActiveBotHolder();
  const { agent } = useAgent({
    agentId: activeBot.current || "default",
    updates: [
      UseAgentUpdate.OnMessagesChanged,
      UseAgentUpdate.OnRunStatusChanged,
    ],
  });

  const isRunning = Boolean(agent.isRunning);
  const wasRunningRef = useRef(false);
  const [recentlyCompleted, setRecentlyCompleted] = useState(false);
  const [speakingTts, setSpeakingTts] = useState(false);
  const [blink, setBlink] = useState(false);
  const [lipSyncFrame, setLipSyncFrame] = useState(0);
  const lastSpokenMessageIdRef = useRef<string | null>(null);

  // Detect turn completion for a brief "done" expression
  useEffect(() => {
    if (wasRunningRef.current && !isRunning) {
      setRecentlyCompleted(true);
      const timer = window.setTimeout(() => setRecentlyCompleted(false), 2400);
      wasRunningRef.current = false;
      return () => window.clearTimeout(timer);
    }
    wasRunningRef.current = isRunning;
    return undefined;
  }, [isRunning]);

  // Natural auto-blink loop
  useEffect(() => {
    let timeoutId = 0;
    let blinkOffId = 0;
    const scheduleBlink = () => {
      const delay = 2600 + Math.random() * 2600;
      timeoutId = window.setTimeout(() => {
        setBlink(true);
        blinkOffId = window.setTimeout(() => {
          setBlink(false);
          scheduleBlink();
        }, 140);
      }, delay);
    };
    scheduleBlink();
    return () => {
      window.clearTimeout(timeoutId);
      window.clearTimeout(blinkOffId);
    };
  }, []);

  // Optional Web Speech API TTS for the latest assistant message when voice is enabled
  useEffect(() => {
    if (!options.voiceEnabled) {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingTts(false);
      return;
    }
    if (isRunning) return;

    const messages = agent.messages ?? [];
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && typeof m.content === "string");
    if (!lastAssistant || lastAssistant.id === lastSpokenMessageIdRef.current) {
      return;
    }
    const text =
      typeof lastAssistant.content === "string"
        ? lastAssistant.content.trim()
        : "";
    if (!text) return;

    lastSpokenMessageIdRef.current = lastAssistant.id;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
    utterance.rate = 1.02;
    utterance.pitch = 1.06;
    utterance.onstart = () => setSpeakingTts(true);
    utterance.onend = () => setSpeakingTts(false);
    utterance.onerror = () => setSpeakingTts(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [agent.messages, isRunning, options.voiceEnabled]);

  const talking = speakingTts || isRunning;

  // Lip-sync frame ticker while talking
  useEffect(() => {
    if (!talking) {
      setLipSyncFrame(0);
      return undefined;
    }
    const interval = window.setInterval(() => {
      setLipSyncFrame((frame) => (frame + 1) % 4);
    }, 125);
    return () => window.clearInterval(interval);
  }, [talking]);

  const expression = mapAgentStatusToExpression({
    isRunning,
    recentlyCompleted,
  });

  return {
    expression,
    talking,
    blink,
    lipSyncFrame,
    isRunning,
  };
}
