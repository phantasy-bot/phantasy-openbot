import { desktopShell } from "@/lib/desktop/shell";

const CHANNEL_NAME = "phantasy:companion";

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
}

export function isTauriDesktop(): boolean {
  return desktopShell() !== null;
}

export async function isFloatingCompanionOpen(): Promise<boolean> {
  const shell = desktopShell();
  if (!shell) return false;
  try {
    return Boolean(await shell.invoke("plugin:phantasy-companion|companion_open"));
  } catch {
    return false;
  }
}

export async function openFloatingCompanion(path?: string): Promise<boolean> {
  const shell = desktopShell();
  if (!shell) return false;
  const open = Boolean(
    await shell.invoke(
      "plugin:phantasy-companion|open_companion",
      path ? { path } : {},
    ),
  );
  const ch = getChannel();
  ch?.postMessage({ open });
  ch?.close();
  return open;
}

export async function closeFloatingCompanion(): Promise<boolean> {
  const shell = desktopShell();
  if (!shell) return false;
  const open = Boolean(
    await shell.invoke("plugin:phantasy-companion|close_companion"),
  );
  const ch = getChannel();
  ch?.postMessage({ open });
  ch?.close();
  return open;
}

export async function startCompanionDrag(): Promise<void> {
  const shell = desktopShell();
  if (!shell) return;
  try {
    await shell.invoke("plugin:window|start_dragging");
  } catch {
    // Ignore outside Tauri or if dragging fails.
  }
}

export function subscribeFloatingCompanion(
  onChange: (open: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => {};

  const ch = getChannel();
  const handleBroadcast = (event: MessageEvent<{ open?: boolean }>) => {
    if (typeof event.data?.open === "boolean") {
      onChange(event.data.open);
    }
  };
  ch?.addEventListener("message", handleBroadcast);

  const shell = desktopShell();
  let listenerId: number | null = null;
  if (shell) {
    try {
      const cb = shell.transformCallback((message: unknown) => {
        const payload = (message as { payload?: boolean })?.payload;
        if (typeof payload === "boolean") {
          onChange(payload);
        }
      });
      void shell
        .invoke("plugin:event|listen", {
          event: "companion-window-changed",
          target: { kind: "Any" },
          handler: cb,
        })
        .then((id) => {
          listenerId = typeof id === "number" ? id : null;
        })
        .catch(() => {
          // Fallback to BroadcastChannel + focus polling below.
        });
    } catch {
      // Ignore Tauri event errors.
    }
  }

  const syncOnFocus = () => {
    void isFloatingCompanionOpen().then(onChange);
  };
  window.addEventListener("focus", syncOnFocus);

  return () => {
    ch?.removeEventListener("message", handleBroadcast);
    ch?.close();
    window.removeEventListener("focus", syncOnFocus);
    if (shell && listenerId !== null) {
      void shell
        .invoke("plugin:event|unlisten", {
          event: "companion-window-changed",
          eventId: listenerId,
        })
        .catch(() => undefined);
    }
  };
}
