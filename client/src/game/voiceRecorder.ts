/**
 * Recording a voice message with the browser's microphone (MediaRecorder).
 * What it records is sent as it is: the server only checks it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_VOICE_MS } from "@game/shared";

/** What a finished recording gives the chat to send. */
export interface Recording {
  audio: ArrayBuffer;
  /** The kind without its codec part, e.g. "audio/webm". */
  mime: string;
  ms: number;
}

/** The kinds the server takes, in the order we'd like them. */
const KINDS = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

/**
 * Clear for speech, and a recording of MAX_VOICE_MS is then about 180 KB. A
 * browser left to choose may take 128,000, and the longest recording is then
 * over MAX_VOICE_BYTES: the server drops it.
 */
export const VOICE_BITS_PER_SECOND = 48_000;

/** The first kind this browser can record, or undefined. */
export function pickRecordingType(supported: (kind: string) => boolean): string | undefined {
  return KINDS.find(supported);
}

/** Whether this page can record: a microphone API, and MediaRecorder (needs https, or localhost). */
export function canRecord(): boolean {
  return typeof MediaRecorder !== "undefined" && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** "0:07" for 7000 ms. */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Why the microphone couldn't be used, as a sentence for the player. */
export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "The microphone is blocked: allow it for this page to send voice messages";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found";
  return "Couldn't start the microphone";
}

export interface VoiceRecorder {
  recording: boolean;
  /** How long the current recording has run. */
  elapsedMs: number;
  /** Why the last start failed, or null. */
  problem: string | null;
  start: () => Promise<void>;
  /** Stop and hand the recording over. */
  stop: () => void;
  /** Stop and throw the recording away. */
  cancel: () => void;
}

/** Records until `stop`, `cancel` or MAX_VOICE_MS; `onDone` gets the recording (not for `cancel`). */
export function useVoiceRecorder(onDone: (recording: Recording) => void): VoiceRecorder {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);

  const finish = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (recorder.current) return;
    setProblem(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      setProblem(microphoneProblem(error));
      return;
    }
    const type = pickRecordingType((kind) => MediaRecorder.isTypeSupported(kind));
    let media: MediaRecorder;
    try {
      media = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: VOICE_BITS_PER_SECOND });
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setProblem("This browser can't record voice messages");
      return;
    }
    const chunks: Blob[] = [];
    const began = Date.now();
    discard.current = false;
    media.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    media.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (ticker.current) clearInterval(ticker.current);
      ticker.current = null;
      recorder.current = null;
      setRecording(false);
      const ms = Math.min(Date.now() - began, MAX_VOICE_MS);
      if (discard.current || chunks.length === 0 || ms < 300) return;
      const kind = (media.mimeType || type || "audio/webm").split(";")[0]!;
      void new Blob(chunks, { type: kind }).arrayBuffer().then((audio) => done.current({ audio, mime: kind, ms }));
    };
    recorder.current = media;
    media.start();
    setElapsedMs(0);
    setRecording(true);
    ticker.current = setInterval(() => {
      const elapsed = Date.now() - began;
      setElapsedMs(elapsed);
      if (elapsed >= MAX_VOICE_MS) finish();
    }, 200);
  }, [finish]);

  const stop = useCallback(() => finish(), [finish]);
  const cancel = useCallback(() => {
    discard.current = true;
    finish();
  }, [finish]);

  // Leaving the page (or the chat) never leaves the microphone on.
  useEffect(
    () => () => {
      discard.current = true;
      finish();
    },
    [finish],
  );

  return { recording, elapsedMs, problem, start, stop, cancel };
}
