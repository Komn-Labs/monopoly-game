import { CHIP_PICTURE, DIE_PICTURE, NIGHT_EYES, NIGHT_LIGHTS, NIGHT_STREET } from "./lobbyArt.js";

/** What falls past the street, each with its own place and pace in night.css. */
const FALLING = [CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE, CHIP_PICTURE, DIE_PICTURE, CHIP_PICTURE];

/**
 * The home and invite pages' background: the toy city after dark, with bets on the table.
 * Only decoration, so screen readers skip it. Everything in it moves with CSS
 * alone, and stands still for anyone who asks for less motion.
 */
export function NightStreet() {
  return (
    <div className="night" aria-hidden="true">
      <div className="night__moon" />
      <div className="night__scene">
        <img src={NIGHT_STREET} alt="" />
        <img className="night__lights" src={NIGHT_LIGHTS} alt="" />
        <img className="night__eyes" src={NIGHT_EYES} alt="" />
      </div>
      <div className="night__fog" />
      <div className="night__fog night__fog--near" />
      {FALLING.map((picture, i) => (
        <span key={i} className="night__fall">
          <img src={picture} alt="" />
        </span>
      ))}
      <div className="night__shade" />
    </div>
  );
}
