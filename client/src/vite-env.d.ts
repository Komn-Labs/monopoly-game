/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The game server's address for a built page hosted apart from it (SPEC.md Part 2, D); unset: the page's own. */
  readonly VITE_GAME_SERVER_URL?: string;
}
