import { type DragEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { type Live2DController, mountLive2D } from "./live2d-runtime";
import { updatePresenceConfig, usePresenceConfig } from "./store";
import { resolvePngtuberFrame } from "./types";
import { useAgentPresence } from "./use-agent-presence";
import { mountVRM, type VRMController } from "./vrm-runtime";

export function PresenceStage({
  minimal = false,
  onAvatarClick,
  fileInputRef: externalFileInputRef,
  className,
}: {
  /** Minimalist Animates.ai mode: no card chrome, just floating character, hint pill, and floor shadow. */
  minimal?: boolean;
  onAvatarClick?: () => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const config = usePresenceConfig();
  const presence = useAgentPresence({ voiceEnabled: config.voiceEnabled });
  const vrmHostRef = useRef<HTMLDivElement | null>(null);
  const vrmControllerRef = useRef<VRMController | null>(null);
  const live2dHostRef = useRef<HTMLDivElement | null>(null);
  const live2dControllerRef = useRef<Live2DController | null>(null);
  const internalFileInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = externalFileInputRef ?? internalFileInputRef;
  const [vrmLoading, setVrmLoading] = useState(false);
  const [vrmError, setVrmError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const useVrm = config.renderer === "vrm" && Boolean(config.vrmUrl);
  const useLive2d =
    config.renderer === "live2d" &&
    Boolean(config.live2dCoreUrl) &&
    Boolean(config.live2dModelUrl);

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

  useEffect(() => {
    const host = live2dHostRef.current;
    if (
      !useLive2d ||
      !config.live2dCoreUrl ||
      !config.live2dModelUrl ||
      !host
    ) {
      live2dControllerRef.current?.destroy();
      live2dControllerRef.current = null;
      return;
    }

    let cancelled = false;
    setVrmLoading(true);
    setVrmError(null);

    mountLive2D(host, {
      coreUrl: config.live2dCoreUrl,
      modelUrl: config.live2dModelUrl,
    })
      .then((controller) => {
        if (cancelled) {
          controller.destroy();
          return;
        }
        live2dControllerRef.current = controller;
        setVrmLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setVrmLoading(false);
        setVrmError(
          error instanceof Error ? error.message : "Failed to load Live2D model",
        );
      });

    return () => {
      cancelled = true;
      live2dControllerRef.current?.destroy();
      live2dControllerRef.current = null;
    };
  }, [useLive2d, config.live2dCoreUrl, config.live2dModelUrl]);

  useEffect(() => {
    const state = {
      talking: presence.talking,
      blink: presence.blink,
      expression: presence.expression,
    };
    vrmControllerRef.current?.setState(state);
    live2dControllerRef.current?.setState(state);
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
        "group relative flex h-full flex-col items-center justify-end overflow-hidden select-none",
        !minimal &&
          "rounded-2xl border border-border/70 bg-card/50 backdrop-blur-md",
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

      {/* Floating Animates-style push-to-talk hint pill */}
      <div className="pointer-events-none z-10 mb-2 rounded-full bg-zinc-900/75 px-3 py-1 text-[11px] font-medium text-zinc-200 opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100">
        {presence.isRunning
          ? `${config.companionName} is thinking...`
          : `Hold ${config.pushToTalkKey} to talk`}
      </div>

      {/* Character Viewport */}
      <div
        onClick={onAvatarClick}
        className={cn(
          "relative flex w-full flex-1 items-end justify-center overflow-hidden",
          onAvatarClick && "cursor-pointer",
        )}
      >
        {useVrm ? (
          <>
            <div ref={vrmHostRef} className="h-full w-full" />
            {vrmLoading && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-zinc-400">
                Loading 3D VRM...
              </div>
            )}
          </>
        ) : useLive2d ? (
          <>
            <div ref={live2dHostRef} className="h-full w-full" />
            {vrmLoading && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-zinc-400">
                Loading Live2D...
              </div>
            )}
          </>
        ) : (
          <img
            src={pngUrl}
            alt={config.companionName}
            className="max-h-full w-auto object-contain transition-transform duration-150"
            style={{
              transform: presence.talking ? "scale(1.015)" : "scale(1)",
            }}
            draggable={false}
          />
        )}

        {/* Subtle floor shadow */}
        <div className="pointer-events-none absolute bottom-1 h-2.5 w-24 rounded-full bg-black/45 blur-md" />
      </div>

      {vrmError && (
        <div className="absolute inset-x-3 bottom-3 rounded-lg border border-destructive/40 bg-destructive/15 px-2.5 py-1.5 text-[11px] text-destructive backdrop-blur-md">
          {vrmError}
        </div>
      )}
    </div>
  );
}
