import { describe, expect, test } from "bun:test";
import {
  daysTogether,
  mapAgentStatusToExpression,
  resolvePngtuberFrame,
} from "../src/presence/types";

describe("phantasy vtuber presence", () => {
  test("maps agent running/completed state to presence expression", () => {
    expect(
      mapAgentStatusToExpression({ isRunning: true, recentlyCompleted: false }),
    ).toBe("working");
    expect(
      mapAgentStatusToExpression({ isRunning: false, recentlyCompleted: true }),
    ).toBe("done");
    expect(
      mapAgentStatusToExpression({ isRunning: false, recentlyCompleted: false }),
    ).toBe("idle");
  });

  test("resolves PNGTuber frames for blink, talking, and idle states", () => {
    expect(
      resolvePngtuberFrame({
        outfit: "tubetop",
        talking: false,
        blink: true,
        expression: "idle",
        lipSyncFrame: 0,
      }),
    ).toBe("/presence/rally/frames/rally-tubetop-eyes-closed-mouth-closed.png");

    expect(
      resolvePngtuberFrame({
        outfit: "tshirt",
        talking: true,
        blink: false,
        expression: "working",
        lipSyncFrame: 1,
      }),
    ).toBe("/presence/rally/frames/rally-tshirt-eyes-open-mouth-open.png");

    expect(
      resolvePngtuberFrame({
        outfit: "tubetop",
        talking: false,
        blink: false,
        expression: "done",
        lipSyncFrame: 0,
      }),
    ).toBe("/presence/rally/frames/rally-tubetop-eyes-open-mouth-open.png");
  });

  test("calculates days together safely", () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(daysTogether(today)).toBe(0);
    expect(daysTogether("invalid-date")).toBe(0);
  });
});
