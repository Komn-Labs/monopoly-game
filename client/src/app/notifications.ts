/**
 * Calling a player back to an online game while they are in another app (13.9): asking for it, remembering it, and telling the server
 * where. The server decides when (server/src/notices.ts); the service worker shows it (notices.ts).
 *
 * The browser's own question comes only after a press on our button, which says what it is for: a "no" to it can't be asked again.
 */
import type { PushAddress } from "@game/shared";

/** `none`: not here (the server or the browser can't); `install`: an iPhone does it only for the game on its home screen; `blocked`: the player said no in the browser itself. */
export type NotifyState = "none" | "install" | "off" | "on" | "blocked";

/** Why the last press came to nothing: Brave keeps push messages turned off in its own settings (it looks like Chrome otherwise), or anything else. */
export type NotifyProblem = "brave" | "failed";

/** The server, as this needs it. */
export interface NotifyServer {
  key(): Promise<string | null>;
  callAt(address: PushAddress): Promise<boolean>;
  stop(): void;
}

/** The browser, as this needs it. */
export interface NotifyBrowser {
  permission(): NotificationPermission;
  /** The browser's question; it must come straight from a press. */
  ask(): Promise<NotificationPermission>;
  /** The service worker, once it runs; null if it never does. */
  worker(): Promise<Pick<ServiceWorkerRegistration, "pushManager" | "getNotifications"> | null>;
  isBrave(): Promise<boolean>;
}

const WANTED_KEY = "boardGame.notifications";

const toBase64 = (bytes: ArrayBuffer | null): string => btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer(0)))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

class NoPushService extends Error {}

export class Notifications {
  private key: string | null = null;
  private working = false;
  private failed: NotifyProblem | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly server: NotifyServer,
    /** null: this browser has no notifications. */
    private readonly browser: NotifyBrowser | null,
    private readonly store: Pick<Storage, "getItem" | "setItem"> | null,
    /** An iPhone's or iPad's browser, where the game must be on the home screen first. */
    private readonly needsInstall = false,
  ) {}

  state = (): NotifyState => {
    if (this.key === null) return "none";
    if (!this.browser) return this.needsInstall ? "install" : "none";
    if (this.browser.permission() === "denied") return "blocked";
    return this.wanted() && this.browser.permission() === "granted" ? "on" : "off";
  };

  /** A press is being worked on; and why the last one came to nothing. */
  busy = (): boolean => this.working;
  problem = (): NotifyProblem | null => this.failed;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private tell(): void {
    this.listeners.forEach((listener) => listener());
  }

  private wanted(): boolean {
    try {
      return this.store?.getItem(WANTED_KEY) === "on";
    } catch {
      return false;
    }
  }
  private want(on: boolean): void {
    try {
      this.store?.setItem(WANTED_KEY, on ? "on" : "off");
    } catch {
      // Private mode: it holds until the page closes at most.
    }
  }

  /**
   * This page took a seat, or came back to it: the server forgets the address with the connection's room, or in a restart.
   * `looking`: the page is shown, so what called the player is done with (a tap can open the room in a new page).
   */
  async seated(looking = true): Promise<void> {
    try {
      this.key = await this.server.key();
    } catch {
      return; // The connection went: the next seat asks again.
    }
    this.tell();
    if (this.state() !== "on") return;
    if (looking) await this.clear();
    await this.callHere().catch((problem) => console.warn("Notifications aren't on:", problem));
  }

  /** The button's press. */
  async turnOn(): Promise<void> {
    if (!this.browser || this.working) return;
    this.working = true;
    this.failed = null;
    this.tell();
    try {
      // Nothing may come before it, or Safari no longer sees the press.
      if ((await this.browser.ask()) === "granted") {
        await this.callHere();
        this.want(true);
      }
    } catch (problem) {
      console.warn("Notifications couldn't be turned on:", problem);
      this.failed = problem instanceof NoPushService && (await this.browser.isBrave().catch(() => false)) ? "brave" : "failed";
    } finally {
      this.working = false;
      this.tell();
    }
  }

  async turnOff(): Promise<void> {
    const cleared = this.clear();
    this.want(false);
    this.failed = null;
    this.server.stop();
    this.tell();
    const subscription = await (await this.browser?.worker())?.pushManager.getSubscription();
    await subscription?.unsubscribe();
    await cleared;
  }

  /** The player is back: what called them is done with. */
  async clear(): Promise<void> {
    if (this.state() !== "on") return;
    for (const shown of (await (await this.browser!.worker())?.getNotifications()) ?? []) shown.close();
  }

  /** Gives the server this browser's address, made for the server's key. */
  private async callHere(): Promise<void> {
    const pushes = (await this.browser!.worker())?.pushManager;
    if (!pushes) throw new Error("no service worker");
    let subscription = await pushes.getSubscription();
    // Made for the key of a server before: this one can't send to it.
    if (subscription && toBase64(subscription.options.applicationServerKey) !== this.key) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await pushes.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(this.key!) }).catch((problem) => {
      throw new NoPushService("the browser got no address from its push service", { cause: problem });
    });
    const address = { endpoint: subscription.endpoint, p256dh: toBase64(subscription.getKey("p256dh")), auth: toBase64(subscription.getKey("auth")) };
    if (!(await this.server.callAt(address))) throw new Error("the server refused this browser's address");
  }
}
