import { savesData } from "../loading/connection.js";
import { CHIP_PICTURE, DIE_PICTURE, NIGHT_EYES, NIGHT_LIGHTS, NIGHT_STREET } from "./lobbyArt.js";
import { TurningPicture } from "./TurningPicture.js";

/** What falls past the street, each with its own place and pace in night.css. */
const FALLING = [CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE, CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE];

/**
 * A phone held upright, also with its keyboard up: it gets the street's middle (it fills the page's height, and the sides are
 * cut off). Not a small one held sideways: on a page wider than three quarters of its height the middle is blown up and loses its top.
 */
const NARROW_STREET = "(max-width: 480px), (max-width: 700px) and (max-aspect-ratio: 3/4)";

/**
 * The invite page's background: the toy city after dark, with bets on the table.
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
        <TurningPicture of={NIGHT_STREET} phone={NARROW_STREET} />
        {!still && <TurningPicture of={NIGHT_LIGHTS} phone={NARROW_STREET} className="night__lights" />}
        {!still && <TurningPicture of={NIGHT_EYES} phone={NARROW_STREET} className="night__eyes" />}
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
