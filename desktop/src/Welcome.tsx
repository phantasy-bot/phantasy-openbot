import { type ReactNode, useState } from "react";
import { CloudSignIn, cloudAddress } from "./CloudSignIn";
import { ConnectToPhantasy, useConnectToPhantasy } from "./ConnectToOpenBot";
import type { Problem } from "./Problem";
import { Lockup } from "./Sections";

export { CloudMarks } from "./CloudMarks";

export const SELF_CONTAINED_SUMMARY =
  "Everything runs on this computer, for trying it or personal use.";
export const SELF_CONTAINED_ASIDE = "Want everything to run on this computer?";
export const CLOUD_TRIAL = "Free usage-based trial.";
export const CLOUD_SUMMARY = `Your companions run in Phantasy Cloud. ${CLOUD_TRIAL}`;
export const BUSINESS_SUMMARY = "Your own cloud or on-prem.";

export const SELF_CONTAINED_NEEDS = [
  "A Mac or a 64-bit Windows PC",
  "16 GB of memory or more",
  "4 CPU cores or more",
  "40 GB of free disk space",
] as const;

export type Hosting = "this-computer" | "connect";

/**
 * Clean, minimalist Animates.ai-inspired thin-client Welcome screen.
 * Connects directly to Phantasy Cloud or your local/self-hosted server with zero 40 GB Podman/k3s VM.
 */
export function Welcome({
  hosting,
  onThisComputer,
  saved,
  failure,
}: {
  hosting: Hosting;
  resumes?: boolean;
  onConnect: () => void;
  onThisComputer: () => void | Promise<void>;
  saved?: {
    address?: string;
    problem?: Problem | null;
    reopen?: () => Promise<void>;
  };
  startDownloads?: () => Promise<void>;
  onInstall: () => void;
  failure?: ReactNode;
}) {
  const cloud = cloudAddress();
  const savedIsCloud =
    Boolean(saved?.address) &&
    saved?.address?.replace(/\/+$/, "") === cloud;

  const [mode, setMode] = useState<"cloud" | "custom">(
    hosting === "connect" && !savedIsCloud ? "custom" : "cloud",
  );

  const signingIn = useConnectToPhantasy({
    address: cloud,
    ...(savedIsCloud ? { problem: saved?.problem, reopen: saved?.reopen } : {}),
    onThisComputer,
    screen: "cloud",
  });

  const connecting = useConnectToPhantasy({
    ...(savedIsCloud ? {} : saved),
    onThisComputer,
    screen: "connect_openbot",
  });

  return (
    <main className="page-first-main">
      <div
        className="sheet connection-sheet setup-layout page-first standalone-layout"
        style={{ maxWidth: 460, margin: "0 auto", textAlign: "center" }}
      >
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
          <Lockup size={32} />
        </div>

        <header className="setup-header-block" style={{ marginBottom: 20 }}>
          <h1>Your AI Companion</h1>
          <p className="lede">
            Lightweight thin client with live 3D VRM &amp; PNGTuber presence.
            Zero local containers required.
          </p>
        </header>

        <div className="setup-body">
          <div className="setup-content" style={{ textAlign: "left" }}>
            {failure}

            {mode === "cloud" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <CloudSignIn connecting={signingIn} focus />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: 12,
                    paddingTop: 8,
                  }}
                >
                  <button
                    type="button"
                    className="text-link inline-link"
                    onClick={() => setMode("custom")}
                  >
                    Connect to Local or Custom Server
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <ConnectToPhantasy
                  connecting={connecting}
                  onBack={() => setMode("cloud")}
                />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    paddingTop: 4,
                  }}
                >
                  <button
                    type="button"
                    className="text-link inline-link"
                    onClick={() => {
                      connecting.change("http://127.0.0.1:3010");
                    }}
                  >
                    Use Local OSS Server (127.0.0.1:3010)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export function HostingMark({ children }: { children: ReactNode }) {
  return (
    <div className="mark-tile mark-icon" aria-hidden="true">
      {children}
    </div>
  );
}
