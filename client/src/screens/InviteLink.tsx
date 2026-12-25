/**
 * The waiting room's invite link (step 7.5, drawn again in 11.10): a button that
 * copies the link to send friends and says whether it worked. Where the browser
 * won't copy, the link is shown as text to select. The top of the room has one,
 * and so does each open seat.
 */
import { useEffect, useRef, useState } from "react";
import { APP_SERVER } from "../nativeApp/inApp.js";
import { browserCopyTools, copyText } from "../game/copyText.js";
import { inviteLink } from "../route.js";
import { RoomIcon } from "./RoomIcons.js";

/** How long "Copied" stays before the button reads as before. */
export const COPIED_MS = 2500;

export type CopyState = "idle" | "copied" | "failed";

/** The website's origin ("https://example.com"), also in the app; none outside a browser. */
const pageOrigin = (): string => APP_SERVER ?? (typeof window === "undefined" ? "" : window.location.origin);

/** `label`: what the button says, "Copy invite link" at the top, "Invite" on an open seat. */
export function InviteLink({ code, label = "Copy invite link", className = "", origin = pageOrigin() }: { code: string; label?: string; className?: string; origin?: string }) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const link = inviteLink(origin, code);

  const copy = async () => {
    const copied = await copyText(link, browserCopyTools());
    setState(copied ? "copied" : "failed");
    clearTimeout(timer.current);
    if (copied) timer.current = setTimeout(() => setState("idle"), COPIED_MS);
  };

  return <InviteLinkView link={link} label={label} className={className} state={state} onCopy={() => void copy()} />;
}

/** The invite link as shown, with the copy state given (so it can be shown without a page). */
export function InviteLinkView({ link, label = "Copy invite link", className = "", state, onCopy }: { link: string; label?: string; className?: string; state: CopyState; onCopy: () => void }) {
  return (
    <div className={`invite ${className}`}>
      <button type="button" className="invite__copy" onClick={onCopy} title={link}>
        <RoomIcon name="link" />
        {state === "copied" ? "✓ Copied" : label}
      </button>
      <div className={`invite__status ${state === "failed" ? "invite__status--failed" : ""}`} role="status">
        {state === "copied" && "Link copied: send it to your friends."}
        {state === "failed" && (
          <>
            <span>Couldn't copy here: select the link and copy it.</span>
            <input className="invite__link" aria-label="Invite link" value={link} readOnly autoFocus onFocus={(e) => e.target.select()} />
          </>
        )}
      </div>
    </div>
  );
}
