import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MAX_CHAT_LENGTH, MAX_VOICE_MS, type ChatMessage, type PlayerId, type VoiceClip } from "@game/shared";
import { createPortal } from "react-dom";
import { PlayerPortrait, PlayerToken } from "../board/PlayerToken.js";
import type { ChatView } from "../game/gamePlaying.js";
import { canCall } from "../game/liveCall.js";
import { SafetyDialog, type SafetyStep } from "../dialogs/SafetyDialog.js";
import { canRecord, formatDuration, useVoiceRecorder } from "../game/voiceRecorder.js";
import { voicePlayer } from "../game/voicePlayer.js";
import type { Look } from "../themes/look.js";
import { useLook } from "../themes/ThemeRoot.js";
import { CallBar, useInCall } from "./CallBar.js";

interface ChatPanelProps {
  chat: ChatView;
  /** A seat's colour (for the dot by its name), or undefined if it isn't known. */
  colorOf: (id: PlayerId) => string | undefined;
  /** As in the waiting room: the player's piece beside each message, and drawn pictures on the buttons. */
  drawn?: boolean;
  /** A heading over the messages, in a game: the chat is then framed as the panel on the other side of the board. The waiting room has its own. */
  title?: string;
}

/** A message's time as the person reads it: hours and minutes. */
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * The room's chat: the messages, oldest first, and a box to write in. Online
 * only. The text is shown as plain text (React escapes it), never as markup.
 */
export function ChatPanel({ chat, colorOf, drawn = false, title }: ChatPanelProps) {
  const look = useLook();
  const [text, setShownText] = useState(chat.draft?.current ?? "");
  const setText = (next: string) => {
    if (chat.draft) chat.draft.current = next;
    setShownText(next);
  };
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const { safety } = chat;
  const [asking, setAsking] = useState<SafetyStep | null>(null);
  const recorder = useVoiceRecorder((clip) => {
    void chat.sendVoice(clip).then(setVoiceProblem);
  });
  // In the live chat the microphone is in use: everyone there hears this player anyway.
  const microphone = useMemo(canRecord, []) && !useInCall(chat.call);
  // Voice messages are quiet while this player records, or the microphone would pick them up.
  useEffect(() => (recorder.recording ? voicePlayer.hold() : undefined), [recorder.recording]);

  // The newest message stays in view. Only the list scrolls: in the waiting room on a
  // phone the chat is far down, and the page must stay where the player is.
  const count = chat.messages.length;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);
  // Also when the list gets shorter (the live chat opens, a tablet turns, the keyboard comes up), unless the
  // player had scrolled up to read.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let atEnd = true;
    let height = el.clientHeight;
    const onScroll = () => {
      // A new height moves the list by itself: that says nothing about the player.
      if (el.clientHeight === height) atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    };
    const watcher = new ResizeObserver(() => {
      height = el.clientHeight;
      if (atEnd) el.scrollTop = el.scrollHeight;
    });
    el.addEventListener("scroll", onScroll, { passive: true });
    watcher.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      watcher.disconnect();
    };
  }, []);

  const personOf = (message: ChatMessage) => safety?.people.find((person) => person.id === message.from);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    const why = await chat.send(clean);
    setSending(false);
    setProblem(why);
    if (why === null) setText("");
  };

  return (
    <section className="chat" aria-label="Chat">
      {title && (
        <h2 className="panel-title chat__title">
          <ChatIcon />
          {title}
        </h2>
      )}
      <ol ref={list} className="chat__messages" role="log" aria-live="polite">
        {chat.messages.length === 0 && <li className="chat__empty">No messages yet</li>}
        {chat.messages.map((message) => (
          <Line
            key={`${message.at}-${message.id}`}
            message={message}
            mine={message.from === chat.me}
            color={colorOf(message.from)}
            piece={drawn}
            portrait={title ? look : null}
            onFlag={personOf(message) && (() => setAsking({ kind: "person", person: personOf(message)!, message }))}
          />
        ))}
      </ol>
      {chat.call && <CallBar call={chat.call} me={chat.me} colorOf={colorOf} canJoin={!chat.readOnly && !recorder.recording && canCall()} />}
      {chat.readOnly ? (
        <p className="chat__empty">You are watching: you can read the chat but not write in it.</p>
      ) : recorder.recording ? (
        <div className="chat__recording" role="status">
          <span className="chat__rec-dot" aria-hidden />
          <span>
            Recording {formatDuration(recorder.elapsedMs)} / {formatDuration(MAX_VOICE_MS)}
          </span>
          <button type="button" className="chat__send" onClick={recorder.stop}>
            Send
          </button>
          <button type="button" className="chat__cancel" onClick={recorder.cancel}>
            Cancel
          </button>
        </div>
      ) : (
      <form className="chat__form" onSubmit={(event) => void send(event)}>
        {microphone && (
          <button
            type="button"
            className="chat__mic"
            onClick={() => {
              setVoiceProblem(null);
              void recorder.start();
            }}
            aria-label="Record a voice message"
            title="Record a voice message"
          >
            {drawn ? <MicIcon /> : "🎤"}
          </button>
        )}
        <input
          className="chat__input"
          type="text"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          placeholder={drawn ? "Message" : "Say something…"}
          aria-label="Message"
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="chat__send" disabled={sending || text.trim() === ""} aria-label="Send">
          {drawn ? <SendIcon /> : "Send"}
        </button>
      </form>
      )}
      {text.length >= MAX_CHAT_LENGTH - 20 && (
        <p className="chat__count">
          {text.length} of {MAX_CHAT_LENGTH}
        </p>
      )}
      {(problem ?? voiceProblem ?? recorder.problem) && (
        <p className="chat__problem" role="alert">
          {problem ?? voiceProblem ?? recorder.problem}
        </p>
      )}
      {safety && safety.people.length > 0 && (
        <button type="button" className="chat__safety" onClick={() => setAsking({ kind: "people" })}>
          <FlagIcon />
          Block or report a player
        </button>
      )}
      {/* Over the whole page: the chat may be in a sheet, which moves. */}
      {safety && asking && createPortal(<SafetyDialog safety={safety} start={asking} onClose={() => setAsking(null)} />, document.body)}
    </section>
  );
}

const ChatIcon = () => (
  <svg className="panel-title__icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4.5V17H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z" />
  </svg>
);

const MicIcon = () => (
  <svg width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <rect x="6.5" y="1.5" width="7" height="11" rx="3.5" />
    <path d="M2.5 10a7.5 7.5 0 0 0 15 0M10 17.5V21" />
  </svg>
);

const SendIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 10h13M10.5 4.5 16 10l-5.5 5.5" />
  </svg>
);

const FlagIcon = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4.5 18V3h10.5l-2.5 4 2.5 4H4.5" />
  </svg>
);

interface LineProps {
  message: ChatMessage;
  mine: boolean;
  color: string | undefined;
  piece: boolean;
  /** Their portrait in a gold ring, as in the players' panel, in place of the piece. */
  portrait: Look | null;
  /** Block or report who wrote it: only for another person's. */
  onFlag?: () => void;
}

function Line({ message, mine, color, piece, portrait, onFlag }: LineProps) {
  return (
    <li className={`chat__line ${mine ? "chat__line--mine" : ""}`}>
      {portrait && color ? (
        <PlayerPortrait look={portrait} color={color} />
      ) : piece && color ? (
        <PlayerToken color={color} className="chat__piece" />
      ) : (
        <span className="chat__dot" style={{ background: color ?? "#9aa1b5" }} aria-hidden />
      )}
      <span className="chat__name">{mine ? "You" : message.name}</span>
      <time className="chat__time" dateTime={new Date(message.at).toISOString()}>
        {clock(message.at)}
      </time>
      {onFlag && (
        <button type="button" className="chat__flag" onClick={onFlag} aria-label={`Block or report ${message.name}`} title="Block or report">
          <FlagIcon />
        </button>
      )}
      {message.voice ? <Voice clip={message.voice} /> : <span className="chat__text">{message.text}</span>}
    </li>
  );
}

/** A voice message to play, or a note that its sound is no longer kept. */
function Voice({ clip }: { clip: VoiceClip }) {
  // Made and given back in the same effect, so the address always works while it is shown.
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!clip.audio) return;
    const made = URL.createObjectURL(new Blob([clip.audio as BlobPart], { type: clip.mime }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [clip.audio, clip.mime]);
  // One voice at a time: starting this one pauses any other.
  const release = useRef<(() => void) | null>(null);
  const letGo = () => {
    release.current?.();
    release.current = null;
  };
  useEffect(() => letGo, []);
  if (!clip.audio) return <span className="chat__text chat__text--gone">🎤 Voice message ({formatDuration(clip.ms)}), no longer available</span>;
  return (
    <span className="chat__voice">
      <span className="chat__text">🎤 Voice message ({formatDuration(clip.ms)})</span>
      <audio
        className="chat__audio"
        controls
        preload="metadata"
        src={url}
        aria-label={`Voice message, ${formatDuration(clip.ms)}`}
        onPlay={(event) => {
          const element = event.currentTarget;
          release.current ??= voicePlayer.started(() => element.pause());
        }}
        onPause={letGo}
        onEnded={letGo}
      />
    </span>
  );
}
