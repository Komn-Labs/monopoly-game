/**
 * Putting the game on the home screen (13.8). Chrome on Android (and on a computer) offers it itself, once: its offer is caught
 * and kept for our own button. An iPhone or an iPad has no such offer, so there the button opens a sheet that shows how
 * (InstallButton.tsx).
 */

/** Chrome's offer (not in TypeScript's types: only Chrome has it). */
export interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** What the button does: Chrome's own question, the sheet that shows how, or there is no button. */
export type WayToInstall = "ask" | "show" | null;

export interface Device {
  userAgent: string;
  touchPoints: number;
  /** Opened from the home screen already. */
  installed: boolean;
  /** Packed in our Android or iPhone app. */
  inApp: boolean;
}

/** An iPad says it is a Mac, but no Mac has a touch screen. */
export const isApple = ({ userAgent, touchPoints }: Pick<Device, "userAgent" | "touchPoints">): boolean => /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);

export function wayToInstall(device: Device, offered: boolean): WayToInstall {
  if (device.installed || device.inApp) return null;
  if (offered) return "ask";
  return isApple(device) ? "show" : null;
}

/** Holds on to Chrome's offer, from before the page is drawn. */
export class Offer {
  private offer: InstallOffer | null = null;
  private readonly listeners = new Set<() => void>();

  listen(page: Pick<Window, "addEventListener">): void {
    page.addEventListener("beforeinstallprompt", (event) => {
      // Not Chrome's own bar at the foot of the page: it would lie over the buttons.
      event.preventDefault();
      this.set(event as InstallOffer);
    });
    page.addEventListener("appinstalled", () => this.set(null));
  }

  private set(offer: InstallOffer | null): void {
    this.offer = offer;
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  here = (): boolean => this.offer !== null;

  /** Chrome's question. It may be asked once: Chrome makes another offer if the answer was no. */
  async ask(): Promise<void> {
    const offer = this.offer;
    if (!offer) return;
    this.set(null);
    await offer.prompt();
  }
}
