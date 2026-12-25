import { useSyncExternalStore } from "react";
import type { PlayerId } from "@game/shared";
import type { CallPerson, CallView, LiveCall } from "../game/liveCall.js";

/** The live chat as the screen uses it. */
export type CallControl = Pick<LiveCall, "view" | "subscribe" | "join" | "leave" | "setMuted">;

const useCall = (call: CallControl): CallView => useSyncExternalStore(call.subscribe, call.view, call.view);

/** What a person's mark says, for those who can't see it. */
function stateOf({ muted, speaking, link, blocked }: CallPerson): string {
  if (blocked) return "blocked";
  if (link === "failed") return "can't connect";
  if (link === "connecting") return "connecting";
  return muted ? "muted" : speaking ? "speaking" : "listening";
}

interface CallBarProps {
  call: CallControl;
  me: PlayerId;
  colorOf: (id: PlayerId) => string | undefined;
  /** This player may join: not a watcher, and the browser can. */
  canJoin: boolean;
}

/** The live chat over the box to write in: who is in it, and Join, or Mute and Leave call. */
export function CallBar({ call, me, colorOf, canJoin }: CallBarProps) {
  const { status, muted, people, problem } = useCall(call);
  if (!canJoin && people.length === 0) return null;
  return (
    <section className={`call ${status === "in" ? "call--in" : ""}`} aria-label="Live chat">
      {people.length > 0 && (
        <ul className="call__people">
          {people.map((person) => (
            <li
              key={person.id}
              className="call__person"
              data-speaking={person.speaking || undefined}
              data-link={person.link}
              title={`${person.name}: ${stateOf(person)}`}
            >
              <span className="call__dot" style={{ background: colorOf(person.id) ?? "#9aa1b5" }} aria-hidden />
              <span className="call__name">{person.id === me ? "You" : person.name}</span>
              {person.blocked && <span className="call__link">blocked</span>}
              {person.muted && !person.blocked && <MicIcon off />}
              {!person.blocked && person.link !== "ok" && <span className="call__link">{person.link === "failed" ? "can't connect" : "connecting…"}</span>}
              <span className="call__state">{stateOf(person)}</span>
            </li>
          ))}
        </ul>
      )}
      {canJoin && (
        <div className="call__buttons">
          {status === "out" ? (
            <button type="button" className="call__button call__button--join" onClick={() => void call.join()}>
              <MicIcon />
              Join live chat
            </button>
          ) : (
            <>
              {status === "in" ? (
                <button type="button" className="call__button" aria-pressed={muted} onClick={() => call.setMuted(!muted)}>
                  <MicIcon off={muted} />
                  {muted ? "Unmute" : "Mute"}
                </button>
              ) : (
                <span className="call__joining" role="status">
                  Joining…
                </span>
              )}
              <button type="button" className="call__button call__button--leave" onClick={call.leave}>
                Leave call
              </button>
            </>
          )}
        </div>
      )}
      {problem && (
        <p className="chat__problem" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** On the button that opens the chat, where it is folded away: this player is in the live chat, so the microphone may be on. */
export function CallMark({ call }: { call: CallControl | undefined }) {
  return call ? <Mark call={call} /> : null;
}

function Mark({ call }: { call: CallControl }) {
  const { status, muted } = useCall(call);
  if (status === "out") return null;
  return <span className="call-mark" data-muted={muted || undefined} role="img" aria-label={muted ? "Live chat, muted" : "Live chat on"} />;
}

/** Whether this player is in the live chat (or joining it). */
export function useInCall(call: CallControl | undefined): boolean {
  const subscribe = call?.subscribe ?? never;
  const now = () => call !== undefined && call.view().status !== "out";
  return useSyncExternalStore(subscribe, now, now);
}
const never = () => () => {};

const MicIcon = ({ off = false }: { off?: boolean }) => (
  <svg className="call__icon" viewBox="0 0 20 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <rect x="6.5" y="1.5" width="7" height="11" rx="3.5" />
    <path d="M2.5 10a7.5 7.5 0 0 0 15 0M10 17.5V21" />
    {off && <path d="M2 2l16 18" />}
  </svg>
);
