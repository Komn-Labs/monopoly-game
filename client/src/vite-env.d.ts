/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The game server's address, built into the Android app only (src/app/packaged.ts). */
  readonly VITE_APP_SERVER?: string;
}
