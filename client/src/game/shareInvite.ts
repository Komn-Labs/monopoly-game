/**
 * Sharing the invite link with the phone's own share sheet (step 13.1): one tap opens
 * WhatsApp, Messages and the rest, which is how a friend's invite is sent from a phone.
 * Used only on a touch screen: a computer's Copy is what its player expects. Where the browser
 * has no share sheet, or sharing fails for another reason, the link is copied instead.
 * The browser's objects are passed in, so each path can be tested without a page.
 */
import { GAME_NAME } from "../name.js";

/** The part of the browser `shareLink` uses; tests pass plain ones. */
export interface ShareTools {
  /** `navigator.share`: opens the phone's share sheet. */
  share?: ((data: { title: string; text: string; url: string }) => Promise<void>) | undefined;
  /** `navigator.canShare`: false for something the sheet can't take. */
  canShare?: ((data: { url: string }) => boolean) | undefined;
  /** The main pointer is a finger (`pointer: coarse`), as on a phone or a tablet. */
  touch: boolean;
}

/** shared: the sheet took it. cancelled: the player closed the sheet, which is an answer and not a failure. no: copy it instead. */
export type ShareResult = "shared" | "cancelled" | "no";

/** Whether the share sheet should be offered instead of Copy. */
export const canShareInvite = (tools: ShareTools): boolean => tools.touch && typeof tools.share === "function";

/** Opens the share sheet for `link`; says whether the link was sent, or whether to copy it instead. Never throws. */
export async function shareInvite(link: string, text: string, tools: ShareTools): Promise<ShareResult> {
  if (!canShareInvite(tools)) return "no";
  try {
    if (tools.canShare && !tools.canShare({ url: link })) return "no";
    await tools.share!({ title: GAME_NAME, text, url: link });
    return "shared";
  } catch (problem) {
    // Closing the sheet rejects with an AbortError: the player changed their mind, so nothing else opens.
    // InvalidStateError: the sheet of an earlier press is still open.
    if (problem instanceof Error && (problem.name === "AbortError" || problem.name === "InvalidStateError")) return "cancelled";
    return "no";
  }
}

/** The browser's own tools, read when sharing (a page without them gets none). */
export function browserShareTools(): ShareTools {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const touch = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);
  return {
    share: nav && typeof nav.share === "function" ? (data) => nav.share(data) : undefined,
    canShare: nav && typeof nav.canShare === "function" ? (data) => nav.canShare(data) : undefined,
    touch,
  };
}
