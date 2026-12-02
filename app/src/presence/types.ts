export type PresenceRenderer = "vrm" | "pngtuber" | "live2d";

export type PresenceExpression =
  | "idle"
  | "working"
  | "waiting_on_user"
  | "done";

export type PresenceOutfit = "tubetop" | "tshirt";

export type PresenceViewMode = "workspace" | "scene" | "overlay" | "portrait";

export type VRMState = {
  talking: boolean;
  blink: boolean;
  expression: PresenceExpression;
  stateId?: string;
};

export type PresenceConfig = {
  companionName: string;
  renderer: PresenceRenderer;
  vrmUrl: string | null;
  vrmName: string | null;
  live2dCoreUrl: string | null;
  live2dModelUrl: string | null;
  outfit: PresenceOutfit;
  viewMode: PresenceViewMode;
  voiceEnabled: boolean;
  micEnabled: boolean;
  stageVisible: boolean;
  ttsEndpoint: string;
  pushToTalkKey: string;
  streakDays: number;
  firstMetDate: string;
};

const TODAY_ISO = () => new Date().toISOString().slice(0, 10);

export const DEFAULT_PRESENCE_CONFIG: PresenceConfig = {
  companionName: "Rally",
  renderer: "pngtuber",
  vrmUrl: null,
  vrmName: null,
  live2dCoreUrl: null,
  live2dModelUrl: null,
  outfit: "tubetop",
  viewMode: "workspace",
  voiceEnabled: false,
  micEnabled: false,
  stageVisible: true,
  ttsEndpoint: "",
  pushToTalkKey: "Right ⌘",
  streakDays: 1,
  firstMetDate: TODAY_ISO(),
};

export function daysTogether(firstMetDate: string): number {
  const start = Date.parse(firstMetDate);
  if (Number.isNaN(start)) return 0;
  const diff = Date.now() - start;
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function mapAgentStatusToExpression(input: {
  isRunning: boolean;
  recentlyCompleted: boolean;
}): PresenceExpression {
  if (input.isRunning) return "working";
  if (input.recentlyCompleted) return "done";
  return "idle";
}

const PNGTUBER_BASE = "/presence/rally/frames";

export function resolvePngtuberFrame(input: {
  outfit: PresenceOutfit;
  talking: boolean;
  blink: boolean;
  expression: PresenceExpression;
  lipSyncFrame: number;
}): string {
  const prefix = input.outfit === "tshirt" ? "rally-tshirt" : "rally-tubetop";
  if (input.blink) {
    return `${PNGTUBER_BASE}/${prefix}-eyes-closed-mouth-closed.png`;
  }
  if (input.talking) {
    if (input.outfit === "tshirt") {
      const frames = [
        `${PNGTUBER_BASE}/rally-tshirt-eyes-open-mouth-closed.png`,
        `${PNGTUBER_BASE}/rally-tshirt-eyes-open-mouth-open.png`,
        `${PNGTUBER_BASE}/rally-tshirt-eyes-closed-mouth-open.png`,
        `${PNGTUBER_BASE}/rally-tshirt-eyes-open-mouth-open.png`,
      ];
      return frames[Math.abs(input.lipSyncFrame) % frames.length]!;
    }
    const frames = [
      `${PNGTUBER_BASE}/rally-tubetop-eyes-open-mouth-closed.png`,
      `${PNGTUBER_BASE}/rally-tubetop-eyes-open-mouth-half.png`,
      `${PNGTUBER_BASE}/rally-tubetop-eyes-open-mouth-open.png`,
      `${PNGTUBER_BASE}/rally-tubetop-eyes-open-mouth-half.png`,
    ];
    return frames[Math.abs(input.lipSyncFrame) % frames.length]!;
  }
  if (input.expression === "done") {
    return `${PNGTUBER_BASE}/${prefix}-eyes-open-mouth-open.png`;
  }
  return `${PNGTUBER_BASE}/${prefix}-eyes-open-mouth-closed.png`;
}
