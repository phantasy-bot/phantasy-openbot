export type PresenceRenderer = "vrm" | "pngtuber";

export type PresenceExpression =
  | "idle"
  | "working"
  | "waiting_on_user"
  | "done";

export type PresenceOutfit = "tubetop" | "tshirt";

export type VRMState = {
  talking: boolean;
  blink: boolean;
  expression: PresenceExpression;
  stateId?: string;
};

export type PresenceConfig = {
  renderer: PresenceRenderer;
  vrmUrl: string | null;
  vrmName: string | null;
  outfit: PresenceOutfit;
  voiceEnabled: boolean;
  stageVisible: boolean;
};

export const DEFAULT_PRESENCE_CONFIG: PresenceConfig = {
  renderer: "pngtuber",
  vrmUrl: null,
  vrmName: null,
  outfit: "tubetop",
  voiceEnabled: false,
  stageVisible: true,
};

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
