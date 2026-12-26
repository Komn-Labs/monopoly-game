/**
 * The loading page while the game's pictures arrive (pictures.ts): the street
 * that builds itself, how many have come, and a tip. Someone who has them
 * already (a second visit) goes straight past it: for the first moment it is
 * only the dark page.
 */
import { useEffect, useState } from "react";
import { lastLook } from "./lastLook.js";
import { LOADING_TIPS, tipAt } from "./loadingTips.js";
import type { PicturesWait } from "./pictures.js";
import { Street } from "./WaitPanel.js";
import { GAME_NAME } from "../name.js";

/** How long the page stays empty, so it doesn't flash past when the pictures are in the browser already. */
export const SHOWN_AFTER_MS = 300;

export function PicturesPage({ wait }: { wait: PicturesWait }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SHOWN_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <main className="loading-page" data-look={lastLook()} aria-busy>
      {shown && <PicturesPanel wait={wait} />}
    </main>
  );
}

const TITLE = "Setting out the board";

export function PicturesPanel({ wait: { done, total } }: { wait: PicturesWait }) {
  const [tip] = useState(() => tipAt(Math.floor(Math.random() * LOADING_TIPS.length), 0));
  const count = `Loading pictures: ${done} of ${total}`;
  return (
    <>
      <h1 className="loading-page__title">{GAME_NAME}</h1>
      <section className="loading" aria-labelledby="loading-title">
        <div className="loading__head">
          <h2 id="loading-title" className="loading__title">
            {TITLE}
          </h2>
          <p className="loading__time">{count}</p>
        </div>
        <Street progress={total ? done / total : 0} label={TITLE} valueText={count} />
        <p className="loading__tip">
          <span className="loading__tip-label">Tip</span> {tip}
        </p>
      </section>
    </>
  );
}
