import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MAX_CHAT_LENGTH, type ChatMessage, type PlayerId, type VoiceClip } from "@game/shared";
import type { ChatView } from "../game/gamePlaying.js";
import { canRecord, formatDuration, useVoiceRecorder } from "../game/voiceRecorder.js";

interface ChatPanelProps {
  chat: ChatView;
  /** A seat's colour (for the dot by its name), or undefined if it isn't known. */
  colorOf: (id: PlayerId) => string | undefined;
}

/** A message's time as the person reads it: hours and minutes. */
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * The room's chat: the messages, oldest first, and a box to write in. Online
 * only. The text is shown as plain text (React escapes it), never as markup.
 */
export function ChatPanel({ chat, colorOf }: ChatPanelProps) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const recorder = useVoiceRecorder((clip) => {
    void chat.sendVoice(clip).then(setVoiceProblem);
  });
  const microphone = useMemo(canRecord, []);

  // The newest message stays in view.
  const count = chat.messages.length;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [count]);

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
      <ol className="chat__messages" role="log" aria-live="polite">
        {chat.messages.length === 0 && <li className="chat__empty">No messages yet</li>}
        {chat.messages.map((message) => (
          <Line key={`${message.at}-${message.id}`} message={message} mine={message.from === chat.me} color={colorOf(message.from)} />
        ))}
        <li ref={end} aria-hidden />
      </ol>
      {chat.readOnly ? (
        <p className="chat__empty">You are watching: you can read the chat but not write in it.</p>
      ) : recorder.recording ? (
        <div className="chat__recording" role="status">
          <span className="chat__rec-dot" aria-hidden />
          <span>Recording {formatDuration(recorder.elapsedMs)}</span>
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
            🎤
          </button>
        )}
        <input
          className="chat__input"
          type="text"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          placeholder="Say something…"
          aria-label="Message"
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="chat__send" disabled={sending || text.trim() === ""}>
          Send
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
    </section>
  );
}

function Line({ message, mine, color }: { message: ChatMessage; mine: boolean; color: string | undefined }) {
  return (
    <li className={`chat__line ${mine ? "chat__line--mine" : ""}`}>
      <span className="chat__dot" style={{ background: color ?? "#9aa1b5" }} aria-hidden />
      <span className="chat__name">{mine ? "You" : message.name}</span>
      <time className="chat__time" dateTime={new Date(message.at).toISOString()}>
        {clock(message.at)}
      </time>
      {message.voice ? <Voice clip={message.voice} /> : <span className="chat__text">{message.text}</span>}
    </li>
  );
}

/** A voice message to play, or a note that its sound is no longer kept. */
function Voice({ clip }: { clip: VoiceClip }) {
  const url = useMemo(
    () => (clip.audio ? URL.createObjectURL(new Blob([clip.audio as BlobPart], { type: clip.mime })) : null),
    [clip.audio, clip.mime],
  );
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  if (!url) return <span className="chat__text chat__text--gone">🎤 Voice message ({formatDuration(clip.ms)}), no longer available</span>;
  return (
    <span className="chat__voice">
      <span className="chat__text">🎤 Voice message ({formatDuration(clip.ms)})</span>
      <audio className="chat__audio" controls preload="metadata" src={url} aria-label={`Voice message, ${formatDuration(clip.ms)}`} />
    </span>
  );
}
