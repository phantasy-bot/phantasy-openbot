import { invoke } from "@tauri-apps/api/core";
import { useEffect, useId, useRef, useState } from "react";
import { ExternalLink } from "./ExternalLink";
import { asProblem, type Problem } from "./Problem";
import { StatusLine } from "./SetupProgress";
import { type ConnectScreen, recordSetupEvent } from "./telemetry";
import {
  APP_TOO_OLD,
  APP_TOO_OLD_SECURITY,
  UpdatePhantasy,
} from "./UpdateOpenBot";

/**
 * What the screen offers after something went wrong, chosen by the problem's `kind`. The sentence
 * is the shell's, shown as given.
 *
 * `field`: the address is what to fix, so the sentence sits under the field and the field has the
 * focus. `sign-in` and `retry`: the screen's one button says Sign in again or Try again. `browser`:
 * this app can't connect to that Phantasy, and a link opens it in the browser. `update`: this app is
 * too old for that Phantasy, and the way on is this app's own update. A kind this app does not know
 * is offered Try again.
 */
type Offer = "field" | "retry" | "sign-in" | "browser" | "update";

function offerFor(kind: string | null | undefined): Offer {
  switch (kind) {
    case "address-invalid":
    case "not-openbot":
    case "single-person":
      return "field";
    case "too-old":
      return "browser";
    case APP_TOO_OLD:
    case APP_TOO_OLD_SECURITY:
      return "update";
    case "sign-in-cancelled":
    case "sign-in-failed":
    case "access-refused":
    case "session-ended":
      return "sign-in";
    default:
      return "retry";
  }
}

function hasTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(
      (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__,
    )
  );
}

/** The typed address as a link the browser can open. The shell takes no scheme as https too. */
function browserAddress(address: string) {
  const typed = address.trim();
  return /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
}

type Phase = "idle" | "checking" | "waiting" | "opening" | "leaving";

/** What went wrong, and what the screen offers for it. `null` offers nothing of its own. */
type Trouble = { problem: Problem; offer: Offer | null };

export type Connecting = ReturnType<typeof useConnectToPhantasy>;

/**
 * Connecting this app to an Phantasy that runs elsewhere: the address, the sign-in in the person's
 * browser, and what went wrong. Held by the first screen, above the choice of where Phantasy runs,
 * so an address typed is still there after a look at the other choice.
 *
 * The shell does the work. `check_openbot_address` says whether there is an Phantasy this app can
 * connect to at the address, and gives it back as it understood it. `connect_to_openbot` opens the
 * browser, waits for the sign-in and then shows that Phantasy in this window. Nothing is installed
 * or started on this computer.
 *
 * `screen` names the screen in usage data: a go at connecting says `started` when the person
 * presses the button, then `failed` or `cancelled` (their own Cancel) with how long it took. The
 * shell says `completed`, with the time since the press, since this page has gone by then.
 * Opening again with the sign-in this computer already has (`reopen`) says nothing, and a go left
 * behind by leaving the screen says nothing when it ends.
 */
export function useConnectToPhantasy({
  address: remembered = "",
  problem: found = null,
  reopen,
  onThisComputer,
  screen,
}: {
  /** The address connected to before, when there is one. */
  address?: string;
  /** What the launch found: a sign-in that ended, or an Phantasy it could not open. */
  problem?: Problem | null;
  /**
   * Opens Phantasy with the sign-in this computer already has. Given when the launch tried that and
   * it failed: Try again does it again, without a new sign-in, while the address is the same.
   */
  reopen?: () => Promise<void>;
  /** Back to Phantasy on this computer. May fail, when a saved connection has to be switched. */
  onThisComputer: () => void | Promise<void>;
  /** The screen this connection is made on, for usage data. */
  screen?: ConnectScreen;
}) {
  const [address, setAddress] = useState(remembered);
  const [phase, setPhase] = useState<Phase>("idle");
  const [trouble, setTrouble] = useState<Trouble | null>(
    found ? { problem: found, offer: offerFor(found.kind) } : null,
  );
  const [reopens, setReopens] = useState(Boolean(reopen));
  // Each go at connecting: one that was cancelled or left behind says nothing when it ends.
  const attempt = useRef(0);
  // When the go at connecting now under way was started, for usage data. Null once it has ended.
  const startedAt = useRef<number | null>(null);
  const waiting = useRef(false);
  const alive = useRef(true);
  const field = useRef<HTMLInputElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  // Where the focus goes once the form is back: it was on a control that was disabled meanwhile.
  const [focus, setFocus] = useState<{ on: "field" | "action" } | null>(null);
  useEffect(() => {
    if (!focus) return;
    (focus.on === "field" ? field : action).current?.focus();
  }, [focus]);

  /**
   * How the go at connecting ended, with how long it took. Said once for each go. `completed` is
   * the shell's to say (`connect_to_openbot`).
   */
  function ended(outcome: "failed" | "cancelled") {
    const began = startedAt.current;
    startedAt.current = null;
    if (!screen || began === null) return;
    recordSetupEvent({
      kind: "openbot_connect",
      screen,
      outcome,
      duration_ms: Math.max(0, Math.round(Date.now() - began)),
    });
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // Leaving the screen while the browser is waited on stops that sign-in.
      if (waiting.current) {
        waiting.current = false;
        if (hasTauriRuntime()) {
          invoke("cancel_connect").catch(() => {});
        }
      }
    };
  }, []);

  async function submit() {
    const typed = address.trim();
    if (!typed || phase !== "idle") return;
    if (!hasTauriRuntime()) {
      window.location.assign(browserAddress(typed));
      return;
    }
    attempt.current += 1;
    const mine = attempt.current;
    const current = () => alive.current && attempt.current === mine;
    setTrouble(null);
    try {
      if (reopens && reopen) {
        setPhase("opening");
        await reopen();
        return;
      }
      startedAt.current = Date.now();
      if (screen)
        recordSetupEvent({
          kind: "openbot_connect",
          screen,
          outcome: "started",
        });
      setPhase("checking");
      const checked = await invoke<{ address: string }>(
        "check_openbot_address",
        { address: typed },
      );
      if (!current()) return;
      setAddress(checked.address);
      setPhase("waiting");
      waiting.current = true;
      await invoke("connect_to_openbot", {
        address: checked.address,
        // The shell counts a connection that worked, since this page has gone to Phantasy by
        // the time it answers: which screen asked, and how long since the button was pressed.
        ...(screen && startedAt.current !== null
          ? {
              screen,
              waitedMs: Math.max(0, Math.round(Date.now() - startedAt.current)),
            }
          : {}),
      });
      if (!current()) return;
      waiting.current = false;
      // Signed in: the shell is showing that Phantasy in this window, and has counted it.
      startedAt.current = null;
      setPhase("opening");
    } catch (error) {
      if (!current()) return;
      waiting.current = false;
      ended("failed");
      const problem = asProblem(error);
      const offer = offerFor(problem.kind);
      setTrouble({ problem, offer });
      // Only Try again opens it with the sign-in this computer has: any other way on signs in anew.
      if (offer !== "retry") setReopens(false);
      setPhase("idle");
      // To the field when the address is what to fix, to the button when it is the way on.
      if (offer !== "browser" && offer !== "update")
        setFocus({ on: offer === "field" ? "field" : "action" });
    }
  }

  /**
   * Stops the sign-in the browser is waited on for. The person chose it, so no problem is shown.
   */
  async function cancel() {
    ended("cancelled");
    attempt.current += 1;
    waiting.current = false;
    setPhase("idle");
    setFocus({ on: "field" });
    await invoke("cancel_connect").catch(() => {});
  }

  async function leave() {
    if (phase !== "idle") return;
    setTrouble(null);
    setPhase("leaving");
    try {
      await onThisComputer();
    } catch (error) {
      if (alive.current) setTrouble({ problem: asProblem(error), offer: null });
    } finally {
      if (alive.current) setPhase("idle");
    }
  }

  return {
    address,
    phase,
    trouble,
    busy: phase !== "idle",
    field,
    action,
    /** A sentence about the address, or about opening it, is not about the next one typed. */
    change(next: string) {
      setAddress(next);
      setTrouble(null);
      setReopens(false);
    },
    submit,
    cancel,
    leave,
  };
}

export const ADDRESS_LABEL = "Server address";

export const ADDRESS_HELP = "Enter your local or custom server URL.";

export const CONNECT_HAND_OFF = "";

/**
 * The first screen's lower half when Phantasy runs elsewhere: one field for its address, what
 * happens next, and Connect. While the browser is waited on, Cancel is the only control.
 *
 * Back goes back to the choice of where Phantasy runs, leaving any saved connection
 * (`connecting.leave`). Every choice there uses this app on this computer, so it is Back, not a way
 * to "use Phantasy on this computer". `onBack` is the screen's own way back, where it has one.
 */
export function ConnectToPhantasy({
  connecting,
  onBack,
}: {
  connecting: Connecting;
  onBack?: () => void;
}) {
  const id = useId();
  const { address, phase, trouble, busy } = connecting;
  const underField = trouble?.offer === "field";
  return (
    <form
      className="connect-to-openbot"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void connecting.submit();
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-address`}>{ADDRESS_LABEL}</label>
        <input
          id={`${id}-address`}
          ref={connecting.field}
          // Not `url`: an address with no scheme is fine, and the shell says what is wrong with one.
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="http://127.0.0.1:3010"
          value={address}
          // Held, not greyed out: the address being signed in to stays readable while it waits.
          readOnly={busy}
          aria-invalid={underField || undefined}
          aria-describedby={
            underField ? `${id}-problem` : `${id}-help ${id}-next`
          }
          onChange={(event) => connecting.change(event.target.value)}
        />
        {!underField && (
          <p id={`${id}-help`} className="footnote address-help">
            {ADDRESS_HELP}
          </p>
        )}
        {trouble && underField && (
          <p
            id={`${id}-problem`}
            className="inline-error address-problem"
            role="alert"
          >
            {trouble.problem.said}
          </p>
        )}
      </div>
      {phase === "waiting" ? (
        <>
          <StatusLine>Finish signing in in your browser.</StatusLine>
          <div className="row">
            <button
              type="button"
              className="quiet"
              onClick={() => void connecting.cancel()}
            >
              Cancel
            </button>
          </div>
        </>
      ) : phase === "opening" ? (
        <StatusLine>Opening Phantasy…</StatusLine>
      ) : (
        <>
          <p id={`${id}-next`} className="footnote">
            {CONNECT_HAND_OFF}
          </p>
          {trouble && !underField && trouble.offer !== "update" && (
            <Trouble trouble={trouble} />
          )}
          {/* This app is too old for that Phantasy: its own update is the way on, and Connect
              comes back once the address is another. The update draws the notice, so a build
              that never updates itself says so in it. */}
          {trouble?.offer === "update" ? (
            <UpdatePhantasy said={trouble.problem.said} />
          ) : (
            <div className="row">
              <button
                type="submit"
                ref={connecting.action}
                disabled={busy || !address.trim()}
              >
                {trouble?.offer === "sign-in"
                  ? "Sign in again"
                  : trouble?.offer === "retry"
                    ? "Try again"
                    : "Connect"}
              </button>
              {trouble?.offer === "browser" && address.trim() && (
                <ExternalLink
                  className="button-link"
                  href={browserAddress(address)}
                >
                  Open in browser
                </ExternalLink>
              )}
            </div>
          )}
          {phase === "checking" && (
            <StatusLine>Checking the address…</StatusLine>
          )}
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => (onBack ? onBack() : void connecting.leave())}
          >
            Back
          </button>
        </>
      )}
    </form>
  );
}

/**
 * The sentence, in a calm notice: the card that waits on the person. A connection that didn't work
 * is not a failed install, so it is not drawn as one: no failure heading and no troubleshooting
 * logs, which are about Phantasy on this computer. The way on is the screen's button, or the link
 * beside it when that Phantasy can only be opened in the browser.
 */
function Trouble({ trouble }: { trouble: Trouble }) {
  return (
    <div className="local-alert needs" role="alert">
      <p>{trouble.problem.said}</p>
    </div>
  );
}
