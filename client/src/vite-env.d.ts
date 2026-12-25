/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The game server's address, built into the Android app only (src/nativeApp/inApp.ts). */
  readonly VITE_APP_SERVER?: string;
}
