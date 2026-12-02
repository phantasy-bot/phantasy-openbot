import { useEffect, useRef, useState } from "react";
import { IconMessagePlus, IconX } from "@/components/icons";
import {
  closeFloatingCompanion,
  startCompanionDrag,
} from "./desktop-bridge";
import { FloatingAskBar } from "./FloatingAskBar";
import { PresenceStage } from "./PresenceStage";
import { usePresenceConfig } from "./store";

/**
 * Transparent frameless floating companion overlay window (Animates.ai-style).
 * Loaded on `?companion=overlay` in a transparent always-on-top Tauri window.
 */
export function FloatingCompanionOverlay() {
  const config = usePresenceConfig();
  const [showAsk, setShowAsk] = useState(false);
  const askInputRef = useRef<HTMLInputElement | null>(null);
  const vrmInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.background;
    const prevBodyBg = body.style.background;
    const prevHtmlBgColor = html.style.backgroundColor;
    const prevBodyBgColor = body.style.backgroundColor;

    html.style.background = "transparent";
    html.style.backgroundColor = "transparent";
    body.style.background = "transparent";
    body.style.backgroundColor = "transparent";
    html.dataset.companionOverlay = "true";

    return () => {
      html.style.background = prevHtmlBg;
      html.style.backgroundColor = prevHtmlBgColor;
      body.style.background = prevBodyBg;
      body.style.backgroundColor = prevBodyBgColor;
      delete html.dataset.companionOverlay;
    };
  }, []);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);

  const handlePointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    dragStartRef.current = { x: event.clientX, y: event.clientY };
    draggedRef.current = false;
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!dragStartRef.current || draggedRef.current) return;
    const dx = event.clientX - dragStartRef.current.x;
    const dy = event.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      draggedRef.current = true;
      dragStartRef.current = null;
      void startCompanionDrag();
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  return (
    <div
      className="group relative flex h-dvh w-screen flex-col items-center justify-end overflow-hidden bg-transparent select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* Floating hover bar — invisible until hovered so the character floats cleanly */}
      <div
        className="absolute top-2.5 right-2.5 left-2.5 z-30 flex items-center justify-between opacity-0 transition-opacity duration-150 group-hover:opacity-100"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onMouseDown={() => void startCompanionDrag()}
          title="Drag companion anywhere on desktop"
          className="inline-flex cursor-grab items-center gap-1 rounded-full bg-zinc-900/75 px-2.5 py-1 text-[11px] font-medium text-zinc-100 shadow-md backdrop-blur-md active:cursor-grabbing"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-3.5"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="4" cy="5.5" r="1.2" />
            <circle cx="8" cy="5.5" r="1.2" />
            <circle cx="12" cy="5.5" r="1.2" />
            <circle cx="4" cy="10.5" r="1.2" />
            <circle cx="8" cy="10.5" r="1.2" />
            <circle cx="12" cy="10.5" r="1.2" />
          </svg>
          <span>{config.companionName}</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setShowAsk((open) => !open);
              setTimeout(() => askInputRef.current?.focus(), 30);
            }}
            title={`Ask ${config.companionName}`}
            className="inline-flex size-7 items-center justify-center rounded-full bg-zinc-900/75 text-zinc-100 shadow-md backdrop-blur-md hover:bg-zinc-800/90"
          >
            <IconMessagePlus className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void closeFloatingCompanion()}
            title="Dock companion back inside window"
            className="inline-flex size-7 items-center justify-center rounded-full bg-zinc-900/75 text-zinc-100 shadow-md backdrop-blur-md hover:bg-zinc-800/90"
          >
            <IconX className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Transparent character stage */}
      <div className="min-h-0 w-full flex-1 bg-transparent">
        <PresenceStage
          minimal
          fileInputRef={vrmInputRef}
          onAvatarClick={() => {
            if (draggedRef.current) {
              draggedRef.current = false;
              return;
            }
            setShowAsk((open) => !open);
            setTimeout(() => askInputRef.current?.focus(), 30);
          }}
          className="h-full w-full bg-transparent"
        />
      </div>

      {/* Compact Ask bar toggled on click */}
      {showAsk && (
        <div
          className="w-full px-3 pb-3"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <FloatingAskBar inputRef={askInputRef} className="w-full" />
        </div>
      )}
    </div>
  );
}
