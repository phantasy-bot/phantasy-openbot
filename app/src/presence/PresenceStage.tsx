import { type DragEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { updatePresenceConfig, usePresenceConfig } from "./store";
import { resolvePngtuberFrame } from "./types";
import { useAgentPresence } from "./use-agent-presence";
import { mountVRM, type VRMController } from "./vrm-runtime";

const EXPRESSION_LABEL: Record<string, string> = {
  idle: "Online",
  working: "Thinking",
  waiting_on_user: "Waiting",
  done: "Ready",
};

export function PresenceStage({ className }: { className?: string }) {
  const config = usePresenceConfig();
  const presence = useAgentPresence({ voiceEnabled: config.voiceEnabled });
  const vrmHostRef = useRef<HTMLDivElement | null>(null);
  const vrmControllerRef = useRef<VRMController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [vrmLoading, setVrmLoading] = useState(false);
  const [vrmError, setVrmError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const useVrm = config.renderer === "vrm" && Boolean(config.vrmUrl);

  // Mount/unmount VRM WebGL runtime when vrmUrl changes
  useEffect(() => {
    const host = vrmHostRef.current;
    if (!useVrm || !config.vrmUrl || !host) {
      vrmControllerRef.current?.destroy();
      vrmControllerRef.current = null;
      return;
    }

    let cancelled = false;
    setVrmLoading(true);
    setVrmError(null);

    mountVRM(host, config.vrmUrl)
      .then((controller) => {
        if (cancelled) {
          controller.destroy();
          return;
        }
        vrmControllerRef.current = controller;
        setVrmLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setVrmLoading(false);
        setVrmError(
          error instanceof Error ? error.message : "Failed to load VRM model",
        );
      });

    return () => {
      cancelled = true;
      vrmControllerRef.current?.destroy();
      vrmControllerRef.current = null;
    };
  }, [useVrm, config.vrmUrl]);

  // Push live agent state to VRM runtime
  useEffect(() => {
    vrmControllerRef.current?.setState({
      talking: presence.talking,
      blink: presence.blink,
      expression: presence.expression,
    });
  }, [presence.talking, presence.blink, presence.expression]);

  const loadVrmFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".vrm")) {
      setVrmError("Please select a .vrm avatar file.");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    updatePresenceConfig({
      renderer: "vrm",
      vrmUrl: objectUrl,
      vrmName: file.name.replace(/\.vrm$/i, ""),
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) loadVrmFile(file);
  };

  const pngUrl = resolvePngtuberFrame({
    outfit: config.outfit,
    talking: presence.talking,
    blink: presence.blink,
    expression: presence.expression,
    lipSyncFrame: presence.lipSyncFrame,
  });

  return (
    <div
      className={cn(
        "relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card/70 backdrop-blur-md",
        dragOver && "ring-2 ring-primary",
        className,
      )}
      data-phantasy-stage=""
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Top status bar */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              presence.isRunning
                ? "animate-pulse bg-amber-500"
                : "bg-emerald-500",
            )}
          />
          <span className="truncate text-xs font-medium text-foreground">
            {useVrm ? (config.vrmName ?? "VRM Avatar") : "Rally"}
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {EXPRESSION_LABEL[presence.expression] ?? "Online"}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              updatePresenceConfig((prev) => ({
                ...prev,
                voiceEnabled: !prev.voiceEnabled,
              }))
            }
            className={cn(
              "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
              config.voiceEnabled
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
            title="Toggle text-to-speech voice"
          >
            {config.voiceEnabled ? "Voice On" : "Muted"}
          </button>
        </div>
      </div>

      {/* Avatar viewport */}
      <div className="relative flex flex-1 items-end justify-center overflow-hidden bg-gradient-to-b from-transparent via-muted/20 to-muted/50 p-3">
        {useVrm ? (
          <>
            <div ref={vrmHostRef} className="h-full w-full" />
            {vrmLoading && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/40 text-xs text-muted-foreground">
                Loading 3D VRM...
              </div>
            )}
          </>
        ) : (
          <img
            src={pngUrl}
            alt="Companion VTuber"
            className="max-h-full w-auto select-none object-contain transition-transform duration-100"
            style={{
              transform: presence.talking ? "scale(1.02)" : "scale(1)",
            }}
            draggable={false}
          />
        )}

        {vrmError && (
          <div className="absolute inset-x-3 bottom-3 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
            {vrmError}
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 px-3 py-2">
        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept=".vrm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) loadVrmFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md bg-muted px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted/80"
          >
            Load .vrm
          </button>
          {useVrm ? (
            <button
              type="button"
              onClick={() =>
                updatePresenceConfig({
                  renderer: "pngtuber",
                  vrmUrl: null,
                  vrmName: null,
                })
              }
              className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Use 2D
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                updatePresenceConfig((prev) => ({
                  ...prev,
                  outfit: prev.outfit === "tubetop" ? "tshirt" : "tubetop",
                }))
              }
              className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Outfit: {config.outfit === "tubetop" ? "A" : "B"}
            </button>
          )}
        </div>
        <span className="text-[10px] text-muted-foreground">
          Drop .vrm anytime
        </span>
      </div>
    </div>
  );
}
