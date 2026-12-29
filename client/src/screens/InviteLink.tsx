/**
 * The waiting room's invite link (step 7.5, drawn again in 11.10): a button that
 * copies the link to send friends and says whether it worked. Where the browser
 * won't copy, the link is shown as text to select. The top of the room has one,
 * and so does each open seat.
 */
import { useEffect, useRef, useState } from "react";
import { APP_SERVER } from "../nativeApp/inApp.js";
import { useBackToClose } from "../game/useBackToClose.js";
import { browserCopyTools, copyText } from "../game/copyText.js";
import { browserShareTools, canShareInvite, shareInvite, type ShareTools } from "../game/shareInvite.js";
import { GAME_NAME } from "../name.js";
import { inviteLink } from "../route.js";
import { RoomIcon } from "./RoomIcons.js";

/** How long "Copied" stays before the button reads as before. */
export const COPIED_MS = 2500;

export type CopyState = "idle" | "copied" | "failed";

/** The website's origin ("https://example.com"), also in the app; none outside a browser. */
const pageOrigin = (): string => APP_SERVER ?? (typeof window === "undefined" ? "" : window.location.origin);

/**
 * `label`: what the button says, "Copy invite link" at the top, "Invite" on an open seat.
 * On a touch screen with a share sheet (a phone) the button opens it instead of copying (13.1);
 * `share` says what the browser can do (tests pass their own).
 */
export function InviteLink({
  code,
  label = "Copy invite link",
  className = "",
  origin = pageOrigin(),
  share = browserShareTools,
}: {
  code: string;
  label?: string;
  className?: string;
  origin?: string;
  share?: () => ShareTools;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const link = inviteLink(origin, code);

  // For the button's picture; what the browser can do is asked again when it is pressed.
  const sharing = canShareInvite(share());

  const copy = async () => {
    // The share sheet first, where there is one; closing it is an answer, and nothing is copied after it.
    const tools = share();
    if (canShareInvite(tools)) {
      const result = await shareInvite(link, `Come and play ${GAME_NAME} with me: room ${code}`, tools);
      if (result !== "no") {
        setState("idle");
        return;
      }
    }
    const copied = await copyText(link, browserCopyTools());
    setState(copied ? "copied" : "failed");
    clearTimeout(timer.current);
    if (copied) timer.current = setTimeout(() => setState("idle"), COPIED_MS);
  };

  return <InviteLinkView link={link} label={label} className={className} state={state} sharing={sharing} onCopy={() => void copy()} onClose={() => setState("idle")} />;
}

/** The invite link as shown, with the copy state given (so it can be shown without a page). */
export function InviteLinkView({
  link,
  label = "Copy invite link",
  className = "",
  state,
  sharing = false,
  onCopy,
  onClose,
}: {
  link: string;
  label?: string;
  className?: string;
  state: CopyState;
  /** The button opens the phone's share sheet (it still copies if that fails). */
  sharing?: boolean;
  onCopy: () => void;
  onClose?: () => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const failed = state === "failed";
  // Focused without scrolling the page to it, which would move the waiting room under the finger on a phone.
  useEffect(() => {
    if (failed) box.current?.focus({ preventScroll: true });
  }, [failed]);
  useBackToClose(() => onClose?.(), failed && onClose !== undefined);
  return (
    <div className={`invite ${className}`}>
      <button type="button" className="invite__copy" onClick={onCopy} title={link}>
        <RoomIcon name={sharing ? "share" : "link"} />
        {state === "copied" ? "✓ Copied" : label}
      </button>
      <div className={`invite__status ${state === "failed" ? "invite__status--failed" : ""}`} role="status">
        {state === "copied" && "Link copied: send it to your friends."}
        {state === "failed" && (
          <>
            <span>Couldn't copy here: select the link and copy it.</span>
            <input ref={box} className="invite__link" aria-label="Invite link" value={link} readOnly onFocus={(e) => e.target.select()} />
            <button type="button" className="text-button" onClick={onClose}>
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}
