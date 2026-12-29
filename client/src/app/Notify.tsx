import { useState, useSyncExternalStore } from "react";
import { Sheet } from "../panels/PhoneParts.js";
import { InstallSheet } from "./InstallButton.js";
import type { NotifyProblem, NotifyState } from "./notifications.js";
import { notifications } from "./useApp.js";

const none = (): NotifyState => "none";
const no = (): boolean => false;
const fine = (): null => null;

/** What the player sees of it, and the two presses. */
export interface NotifyView {
  state: NotifyState;
  busy: boolean;
  problem: NotifyProblem | null;
  onTurnOn: () => void;
  onTurnOff: () => void;
}

export function useNotify(): NotifyView {
  const { subscribe } = notifications;
  return {
    state: useSyncExternalStore(subscribe, notifications.state, none),
    busy: useSyncExternalStore(subscribe, notifications.busy, no),
    problem: useSyncExternalStore(subscribe, notifications.problem, fine),
    onTurnOn: () => void notifications.turnOn(),
    onTurnOff: () => void notifications.turnOff(),
  };
}

const Bell = ({ on }: { on: boolean }) => (
  <svg className="notify__bell" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </svg>
);

/** Online only, for a player: the bell in the waiting room's top bar. It opens the sheet that says what it is for; the browser's own question comes after that. */
export function NotifyBell({ className = "" }: { className?: string }) {
  return <NotifyBellView {...useNotify()} className={className} />;
}

export function NotifyBellView({ className = "", ...view }: NotifyView & { className?: string }) {
  const [open, setOpen] = useState<"about" | "install" | null>(null);
  if (view.state === "none") return null;
  const on = view.state === "on";
  return (
    <>
      <button type="button" className={`notify ${on ? "notify--on" : ""} ${className}`} onClick={() => setOpen("about")} aria-label={on ? "Notifications are on" : "Notifications are off"}>
        <Bell on={on} />
        <span className="notify__words">{on ? "Notifications on" : "Notify me"}</span>
      </button>
      {open === "about" && (
        <Sheet title="Notifications" onClose={() => setOpen(null)}>
          <NotifyAbout {...view} onInstall={() => setOpen("install")} />
        </Sheet>
      )}
      {open === "install" && <InstallSheet onClose={() => setOpen(null)} />}
    </>
  );
}

/** What it is for, and turning it on or off. */
export function NotifyAbout({ state, busy, problem, onTurnOn, onTurnOff, onInstall }: NotifyView & { onInstall: () => void }) {
  return (
    <div className="notify-about">
      <p>In another app while you wait? The game can call you back:</p>
      <ul>
        <li>when the host starts the game</li>
        <li>when it’s your turn</li>
        <li>when someone offers you a trade</li>
        <li>when you have 20 seconds left to play</li>
      </ul>
      <p className="notify-about__small">Only for the game you are in, and never while you look at it.</p>
      <p role="status" className="notify-about__status">
        {state === "on" && "Notifications are on."}
        {state === "blocked" && BLOCKED}
        {state === "install" && "On an iPhone or iPad this works once the game is on your home screen."}
        {problem && state === "off" && FAILED[problem]}
      </p>
      {state === "off" && (
        <button type="button" className="notify-about__go" disabled={busy} onClick={onTurnOn}>
          {busy ? "Turning on…" : "Turn on"}
        </button>
      )}
      {state === "on" && (
        <button type="button" className="notify-about__go notify-about__go--quiet" onClick={onTurnOff}>
          Turn off
        </button>
      )}
      {state === "install" && (
        <button type="button" className="notify-about__go" onClick={onInstall}>
          Show me how
        </button>
      )}
    </div>
  );
}

const BLOCKED = "Your browser blocks notifications from this site. Allow them in its settings for this site, then come back.";
const FAILED: Record<NotifyProblem, string> = {
  brave: "Brave keeps these turned off. In its privacy settings, turn on “Use Google services for push messaging”, start Brave again, then try here.",
  failed: "This browser couldn’t turn them on. Please try again later.",
};

/** In the game's menu: on or off in one press, or why it can't be. */
export function NotifySwitch({ className }: { className: string }) {
  return <NotifySwitchView {...useNotify()} className={className} />;
}

export function NotifySwitchView({ state, busy, problem, onTurnOn, onTurnOff, className }: NotifyView & { className: string }) {
  const [why, setWhy] = useState(false);
  if (state === "none") return null;
  const cant = state === "blocked" || state === "install";
  return (
    <>
      <button type="button" className={className} aria-pressed={state === "on"} disabled={busy} onClick={() => (cant ? setWhy(true) : state === "on" ? onTurnOff() : onTurnOn())}>
        {state === "on" ? "Notifications on" : "Notifications off"}
      </button>
      {why && state === "blocked" && (
        <p className="notify-why" role="alert">
          {BLOCKED}
        </p>
      )}
      {why && state === "install" && <InstallSheet onClose={() => setWhy(false)} />}
      {problem && state === "off" && (
        <p className="notify-why" role="alert">
          {FAILED[problem]}
        </p>
      )}
    </>
  );
}

/** Under "While you were away": the moment a player sees that they missed something. */
export function NotifyHint() {
  return <NotifyHintView {...useNotify()} />;
}

export function NotifyHintView({ state, busy, problem, onTurnOn }: NotifyView) {
  // It says so once it is on, and offers nothing it can't do here.
  const [pressed, setPressed] = useState(false);
  if (state !== "off" && !(pressed && state === "on")) return null;
  return (
    <p className="notify-hint">
      {state === "on" ? (
        "The game calls you back next time."
      ) : problem ? (
        FAILED[problem]
      ) : (
        <button
          type="button"
          className="notify-hint__go"
          disabled={busy}
          onClick={() => {
            setPressed(true);
            onTurnOn();
          }}
        >
          Notify me next time
        </button>
      )}
    </p>
  );
}
