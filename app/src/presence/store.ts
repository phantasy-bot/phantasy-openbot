import { useSyncExternalStore } from "react";
import { DEFAULT_PRESENCE_CONFIG, type PresenceConfig } from "./types";

const STORAGE_KEY = "phantasy:presence-config:v1";
const BROADCAST_NAME = "phantasy:presence-sync";

function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(BROADCAST_NAME);
  } catch {
    return null;
  }
}

function readStoredConfig(): PresenceConfig {
  if (typeof window === "undefined") return DEFAULT_PRESENCE_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PRESENCE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PresenceConfig>;
    return {
      ...DEFAULT_PRESENCE_CONFIG,
      ...parsed,
      // Blob URLs do not survive full page reloads; fall back cleanly to PNGTuber if needed.
      vrmUrl:
        typeof parsed.vrmUrl === "string" && !parsed.vrmUrl.startsWith("blob:")
          ? parsed.vrmUrl
          : null,
      renderer:
        parsed.renderer === "vrm" &&
        typeof parsed.vrmUrl === "string" &&
        !parsed.vrmUrl.startsWith("blob:")
          ? "vrm"
          : "pngtuber",
    };
  } catch {
    return DEFAULT_PRESENCE_CONFIG;
  }
}

let currentConfig: PresenceConfig = readStoredConfig();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      currentConfig = readStoredConfig();
      emit();
    }
  });
  const ch = getSyncChannel();
  ch?.addEventListener("message", () => {
    currentConfig = readStoredConfig();
    emit();
  });
}

export function updatePresenceConfig(
  patch:
    | Partial<PresenceConfig>
    | ((prev: PresenceConfig) => PresenceConfig),
): void {
  currentConfig =
    typeof patch === "function"
      ? patch(currentConfig)
      : { ...currentConfig, ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(currentConfig));
      const ch = getSyncChannel();
      ch?.postMessage({ updated: true });
      ch?.close();
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }
  emit();
}

export function usePresenceConfig(): PresenceConfig {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => currentConfig,
    () => DEFAULT_PRESENCE_CONFIG,
  );
}
