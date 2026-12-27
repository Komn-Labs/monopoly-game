import { useEffect, useState, useSyncExternalStore } from "react";
import { savesData } from "../loading/connection.js";
import { openImage, tryHard } from "../loading/heldPictures.js";
import { CHIP_PICTURE, DIE_PICTURE, NIGHT_EYES, NIGHT_LIGHTS, NIGHT_STREET } from "./lobbyArt.js";

/** What falls past the street, each with its own place and pace in night.css. */
const FALLING = [CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE, CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE];

/**
 * A phone held upright, also with its keyboard up. Not a small one held sideways: on a page wider than three quarters of
 * its height the middle is blown up and loses its top.
 */
const NARROW_STREET = "(max-width: 480px), (max-width: 700px) and (max-aspect-ratio: 3/4)";

const watchNarrow = (changed: () => void): (() => void) => {
  const query = window.matchMedia(NARROW_STREET);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const narrowNow = (): boolean => typeof window !== "undefined" && (window.matchMedia?.(NARROW_STREET).matches ?? false);

/**
 * One layer of the street: on a page as narrow as a phone, its middle (it fills the page's height, and the sides are cut off).
 * When the page is turned, the picture it had stays until the other one is here: a phone with no internet can't get it. (Not
 * <source>, which leaves a broken picture then, and Chrome doesn't even say so.) One that never came leaves the dark sky.
 */
function Layer({ of, className }: { of: { wide: string; phone: string }; className?: string }) {
  const wanted = useSyncExternalStore(watchNarrow, narrowNow, () => false) ? of.phone : of.wide;
  const [shown, setShown] = useState<string | null>(wanted);
  useEffect(() => {
    if (shown === wanted) return;
    let over = false;
    const ask = () => void tryHard(() => openImage(wanted)).then((came) => came && !over && setShown(wanted));
    ask();
    window.addEventListener("online", ask);
    return () => {
      over = true;
      window.removeEventListener("online", ask);
    };
  }, [shown, wanted]);
  return shown && <img className={className} src={shown} alt="" onError={() => setShown(null)} />;
}

/**
 * The home and invite pages' background: the toy city after dark, with bets on the table.
 * Only decoration, so screen readers skip it. Everything in it moves with CSS
 * alone, and stands still for anyone who asks for less motion.
 */
export function NightStreet() {
  // With the data saver the street stands still: what only moves over it isn't fetched.
  const still = savesData();
  return (
    <div className={still ? "night night--still" : "night"} aria-hidden="true">
      <div className="night__moon" />
      <div className="night__scene">
        <Layer of={NIGHT_STREET} />
        {!still && <Layer of={NIGHT_LIGHTS} className="night__lights" />}
        {!still && <Layer of={NIGHT_EYES} className="night__eyes" />}
      </div>
      {!still && <div className="night__fog" />}
      {!still && <div className="night__fog night__fog--near" />}
      {(still ? [] : FALLING).map((picture, i) => (
        <span key={i} className="night__fall">
          <img src={picture} alt="" />
        </span>
      ))}
      <div className="night__shade" />
    </div>
  );
}
