import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { updatePresenceConfig, usePresenceConfig } from "./store";
import type { PresenceOutfit, PresenceViewMode } from "./types";

type Tab = "preferences" | "companion" | "opensource";

export function CompanionPreferencesModal({
  open,
  onClose,
  onPickVrm,
}: {
  open: boolean;
  onClose: () => void;
  onPickVrm: () => void;
}) {
  const config = usePresenceConfig();
  const [tab, setTab] = useState<Tab>("preferences");

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[520px] w-full max-w-3xl overflow-hidden rounded-2xl border border-white/12 bg-zinc-950/95 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Sidebar */}
        <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-white/10 bg-zinc-900/50 p-3">
          <div className="space-y-1">
            <div className="px-2.5 py-2 text-xs font-medium text-zinc-400">
              Phantasy OpenBot
            </div>
            {(
              [
                { id: "preferences", label: "Preferences" },
                { id: "companion", label: "Companion" },
                { id: "opensource", label: "Open Source" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                  tab === item.id
                    ? "bg-white/12 text-white"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="space-y-1 px-2.5 text-[11px] text-zinc-500">
            <div>MIT Open Source</div>
            <div>CopilotKit OpenBot Core</div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex flex-1 flex-col overflow-y-auto p-6">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-base font-semibold capitalize">{tab}</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              Done
            </button>
          </div>

          {tab === "preferences" && (
            <div className="space-y-5 text-xs">
              <section className="space-y-2">
                <h3 className="text-[11px] font-medium text-zinc-400">
                  Controls
                </h3>
                <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/[0.03]">
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <span>Push-to-Talk / Quick Ask key</span>
                    <input
                      type="text"
                      value={config.pushToTalkKey}
                      onChange={(e) =>
                        updatePresenceConfig({ pushToTalkKey: e.target.value })
                      }
                      className="w-24 rounded-md border border-white/15 bg-zinc-900 px-2 py-1 text-center text-[11px] text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <span>View Mode</span>
                    <select
                      value={config.viewMode}
                      onChange={(e) =>
                        updatePresenceConfig({
                          viewMode: e.target.value as PresenceViewMode,
                          stageVisible: true,
                        })
                      }
                      className="rounded-md border border-white/15 bg-zinc-900 px-2 py-1 text-[11px] text-white"
                    >
                      <option value="workspace">Workspace (⌃⇧1)</option>
                      <option value="scene">Scene (⌃⇧2)</option>
                      <option value="overlay">Overlay (⌃⇧3)</option>
                      <option value="portrait">Portrait (⌃⇧4)</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-[11px] font-medium text-zinc-400">
                  Audio & Voice
                </h3>
                <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/[0.03]">
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <span>Voice Synthesis (TTS)</span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePresenceConfig((p) => ({
                          ...p,
                          voiceEnabled: !p.voiceEnabled,
                        }))
                      }
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-medium",
                        config.voiceEnabled
                          ? "bg-white text-zinc-950"
                          : "bg-white/10 text-zinc-300",
                      )}
                    >
                      {config.voiceEnabled ? "On" : "Off"}
                    </button>
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <span>Custom TTS Endpoint (optional)</span>
                    <input
                      type="url"
                      placeholder="http://localhost:8880/v1/audio/speech"
                      value={config.ttsEndpoint}
                      onChange={(e) =>
                        updatePresenceConfig({ ttsEndpoint: e.target.value })
                      }
                      className="w-60 rounded-md border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] text-white placeholder:text-zinc-500"
                    />
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === "companion" && (
            <div className="space-y-5 text-xs">
              <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/[0.03]">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>Companion Name</span>
                  <input
                    type="text"
                    value={config.companionName}
                    onChange={(e) =>
                      updatePresenceConfig({
                        companionName: e.target.value || "Rally",
                      })
                    }
                    className="w-36 rounded-md border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] text-white"
                  />
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>Avatar Renderer</span>
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400">
                      {config.renderer === "vrm"
                        ? (config.vrmName ?? "3D VRM")
                        : "2D PNGTuber"}
                    </span>
                    <button
                      type="button"
                      onClick={onPickVrm}
                      className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                    >
                      Load .vrm
                    </button>
                    {config.renderer === "vrm" && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePresenceConfig({
                            renderer: "pngtuber",
                            vrmUrl: null,
                            vrmName: null,
                          })
                        }
                        className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
                      >
                        Reset 2D
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span>2D Outfit</span>
                  <select
                    value={config.outfit}
                    onChange={(e) =>
                      updatePresenceConfig({
                        outfit: e.target.value as PresenceOutfit,
                      })
                    }
                    className="rounded-md border border-white/15 bg-zinc-900 px-2 py-1 text-[11px] text-white"
                  >
                    <option value="tubetop">Style A</option>
                    <option value="tshirt">Style B</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-medium text-zinc-400">
                  Live2D (Optional BYO Cubism Core)
                </h3>
                <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    VRM and PNGTuber work out of the box (MIT). To render Live2D
                    Cubism models, supply your own{" "}
                    <code className="text-zinc-200">
                      live2dcubismcore.min.js
                    </code>{" "}
                    from Live2D&apos;s official SDK and a{" "}
                    <code className="text-zinc-200">.model3.json</code> URL.
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-zinc-300">Cubism Core</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://.../live2dcubismcore.min.js"
                        value={config.live2dCoreUrl ?? ""}
                        onChange={(e) =>
                          updatePresenceConfig({
                            live2dCoreUrl: e.target.value || null,
                          })
                        }
                        className="w-56 rounded-md border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] text-white placeholder:text-zinc-500"
                      />
                      <label className="cursor-pointer rounded-md bg-white/10 px-2 py-1 text-[11px] text-white hover:bg-white/20">
                        File
                        <input
                          type="file"
                          accept=".js"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            updatePresenceConfig({
                              live2dCoreUrl: URL.createObjectURL(file),
                            });
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-zinc-300">
                      Model (.model3.json)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://.../model.model3.json"
                        value={config.live2dModelUrl ?? ""}
                        onChange={(e) =>
                          updatePresenceConfig({
                            live2dModelUrl: e.target.value || null,
                          })
                        }
                        className="w-56 rounded-md border border-white/15 bg-zinc-900 px-2.5 py-1 text-[11px] text-white placeholder:text-zinc-500"
                      />
                      <button
                        type="button"
                        disabled={
                          !config.live2dCoreUrl || !config.live2dModelUrl
                        }
                        onClick={() =>
                          updatePresenceConfig({ renderer: "live2d" })
                        }
                        className="rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-950 disabled:opacity-40"
                      >
                        Use Live2D
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-medium text-zinc-400">
                  Connectors & Channels
                </h3>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
                  <div>
                    <div className="font-medium text-white">
                      MCP, Telegram, Slack & Tools
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Connect your companion to external tools via OpenBot
                    </div>
                  </div>
                  <Link
                    to="/connections"
                    onClick={onClose}
                    className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-medium text-zinc-950 hover:bg-zinc-200"
                  >
                    Manage
                  </Link>
                </div>
              </div>
            </div>
          )}

          {tab === "opensource" && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                <div className="text-sm font-semibold text-white">
                  100% Open Source & Local-First
                </div>
                <p className="leading-relaxed text-zinc-400">
                  Phantasy OpenBot runs on CopilotKit&apos;s MIT-licensed
                  OpenBot runtime with a modular VTuber presence layer. No
                  subscriptions or lock-in: bring your own VRM avatars, local
                  LLMs, Kokoro/VN-TTS endpoints, and MCP servers.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="font-medium text-white">VRM 0.x & 1.0</div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    Drop any `.vrm` file onto the stage for real-time Three.js
                    lip-sync and expressions.
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="font-medium text-white">Upstream Sync</div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    Run{" "}
                    <code className="text-zinc-200">
                      scripts/sync-upstream.sh
                    </code>{" "}
                    to pull latest CopilotKit/openbot updates cleanly.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
