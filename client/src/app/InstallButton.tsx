import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../game/useBackToClose.js";
import { GAME_NAME } from "../name.js";
import { offer, useWayToInstall } from "./useApp.js";
import type { WayToInstall } from "./install.js";

/** "Install the app": only where the browser can, and never in the installed game itself. */
export function InstallButton({ className = "text-button" }: { className?: string }) {
  return <InstallButtonView way={useWayToInstall()} className={className} onAsk={() => void offer.ask()} />;
}

/** The button with the way given (so it can be shown without Chrome's offer or an iPhone). */
export function InstallButtonView({ way, className, onAsk }: { way: WayToInstall; className: string; onAsk: () => void }) {
  const [showing, setShowing] = useState(false);
  if (!way) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => (way === "ask" ? onAsk() : setShowing(true))}>
        Install the app
      </button>
      {/* Beside the page, not in it: the page's own styles for words and buttons aren't for a window. */}
      {showing && createPortal(<InstallSheet onClose={() => setShowing(false)} />, document.body)}
    </>
  );
}

/** Safari's Share sign: a box with an arrow out of it. */
const ShareSign = () => (
  <svg className="install__sign" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Share">
    <path d="M12 15V3M8 7l4-4 4 4M8 11H6v10h12V11h-2" />
  </svg>
);
const AddSign = () => (
  <svg className="install__sign" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
);

/** On an iPhone or an iPad only the player can do it: how. */
export function InstallSheet({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(() => box.current?.focus(), []);
  const close = () => {
    onClose();
    opener?.focus?.();
  };
  useBackToClose(close);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  return (
    <div className="terms-backdrop" onClick={close}>
      <div ref={box} className="terms install" role="dialog" aria-modal="true" aria-labelledby="install-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <h2 id="install-title">{GAME_NAME} on your home screen</h2>
        <p>It then opens like an app: its own icon, the whole screen, and a game on one phone works without internet.</p>
        <ol className="install__steps">
          <li>
            <span>
              Tap <ShareSign /> in your browser. If you don’t see it, it is behind <strong>•••</strong>.
            </span>
          </li>
          <li>
            <span>
              Tap <AddSign /> <strong>Add to Home Screen</strong>. You may have to scroll down to it.
            </span>
          </li>
          <li>
            <span>
              Tap <strong>Add</strong>.
            </span>
          </li>
        </ol>
        <div className="terms__foot">
          <button type="button" className="dark-button" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
