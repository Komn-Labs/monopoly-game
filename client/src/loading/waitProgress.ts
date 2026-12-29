/**
 * How a wait is going, in words and as a share done, for the loading page
 * (WaitPanel.tsx). Pure, so it is easy to test.
 *
 * The longest wait is a sleeping game server (Render's free plan), which takes
 * about a minute to wake: NN/g's advice for a wait over 10 seconds is a
 * progress bar that keeps moving, what is happening, and how long it usually
 * takes. A wake-up can't report how far it has got, so the bar follows the
 * time waited, slowing as it nears the end and never quite reaching it; it
 * fills when the server answers.
 */
import type { ThemeId } from "@game/shared";
import type { PanelWait } from "../game/problems.js";

/** What is being waited for: the server (home and invite pages), or getting back into your game. */
export type WaitKind = "server" | "rejoin";

/** About how long a sleeping server takes to wake, said on the page. */
export const USUAL_WAKE_MS = 60_000;

/** The steps of a wait, as each theme tells them. */
export interface WaitStep {
  label: string;
  /** Shown under the step while it is the one going on. */
  detail?: string;
}

const STEPS: Record<ThemeId, Record<WaitKind, WaitStep[]>> = {
  city: {
    server: [
      { label: "Unpacking the city" },
      { label: "Phoning city hall" },
      { label: "Switching the streetlights on", detail: "The game server sleeps when the city is quiet." },
      { label: "Doors open" },
    ],
    rejoin: [
      { label: "Unpacking the city" },
      { label: "Phoning city hall" },
      { label: "Switching the streetlights on", detail: "The game server sleeps when the city is quiet." },
      { label: "Finding your seat" },
    ],
  },
  lastEncore: {
    server: [
      { label: "Unloading the van" },
      { label: "Phoning the venue" },
      { label: "Testing the amps", detail: "The game server sleeps when the stage is empty." },
      { label: "Doors open" },
    ],
    rejoin: [
      { label: "Unloading the van" },
      { label: "Phoning the venue" },
      { label: "Testing the amps", detail: "The game server sleeps when the stage is empty." },
      { label: "Finding your place" },
    ],
  },
  kingdom: {
    server: [
      { label: "Unrolling the map" },
      { label: "Sending a raven" },
      { label: "Lighting the torches", detail: "The game server sleeps when the kingdom is quiet." },
      { label: "The gates open" },
    ],
    rejoin: [
      { label: "Unrolling the map" },
      { label: "Sending a raven" },
      { label: "Lighting the torches", detail: "The game server sleeps when the kingdom is quiet." },
      { label: "Finding your seat" },
    ],
  },
};

export const waitSteps = (look: ThemeId, kind: WaitKind): WaitStep[] => STEPS[look][kind];

/**
 * Which step is going on (0-based; the page itself, step 0, is always done):
 * reaching the server, waking it, or the last step once it has answered.
 */
export function currentStep(server: PanelWait): number {
  if (server === "connected") return 3;
  return server === "connecting" ? 1 : 2;
}

/**
 * The share done, 0 to 1, after `elapsedMs` of waiting. Connecting takes the
 * bar to 15%; waking eases it toward 92% (about 84% after a usual minute);
 * once the server answers, a server wait is done and getting back into a game
 * stands at 95% until the game arrives.
 */
export function waitProgress(server: PanelWait, kind: WaitKind, elapsedMs: number): number {
  const t = Math.max(0, elapsedMs);
  if (server === "connected") return kind === "server" ? 1 : 0.95;
  if (server === "connecting") return 0.05 + 0.1 * Math.min(1, t / 3000);
  return Math.min(0.92, 0.15 + 0.77 * (1 - Math.exp(-Math.max(0, t - 3000) / 25_000)));
}

/** What to say about the time: how long it has been, and what to expect. */
export function waitTimeNote(server: PanelWait, elapsedMs: number): string {
  if (server === "connected") return "Ready";
  const seconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  if (server === "connecting") return seconds < 1 ? "Just a moment" : `${seconds} s`;
  if (elapsedMs < USUAL_WAKE_MS) return `${seconds} s · usually under a minute`;
  return `${seconds} s · taking longer than usual, still trying`;
}
