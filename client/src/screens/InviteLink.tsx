/**
 * The waiting room's invite link (step 7.5): the link to send friends, with a
 * Copy link button that says whether it worked. The link is also shown as
 * text to select, for a browser that won't copy.
 */
import { useEffect, useRef, useState } from "react";
import { browserCopyTools, copyText } from "../game/copyText.js";
import { inviteLink } from "../route.js";

/** How long "Copied" stays before the button reads "Copy link" again. */
export const COPIED_MS = 2500;

export type CopyState = "idle" | "copied" | "failed";

/** This page's origin ("https://example.com"); none outside a browser. */
const pageOrigin = (): string => (typeof window === "undefined" ? "" : window.location.origin);

export function InviteLink({ code, origin = pageOrigin() }: { code: string; origin?: string }) {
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

  return <InviteLinkView link={link} state={state} onCopy={() => void copy()} />;
}

/** The invite link as shown, with the copy state given (so it can be shown without a page). */
export function InviteLinkView({ link, state, onCopy }: { link: string; state: CopyState; onCopy: () => void }) {
  return (
    <div className="invite">
      <label className="online__field invite__field">
        Invite link
        <input className="invite__link" value={link} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <button type="button" className="roll-button invite__copy" onClick={onCopy}>
        {state === "copied" ? "✓ Copied" : "Copy link"}
      </button>
      <p className={`invite__status ${state === "failed" ? "invite__status--failed" : ""}`} role="status">
        {state === "copied" && "Link copied: send it to your friends."}
        {state === "failed" && "Couldn't copy here: select the link and copy it."}
      </p>
    </div>
  );
}
