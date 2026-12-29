import { savesData } from "../loading/connection.js";
import { HOME_BOARD, HOME_DICE, HOME_KEYMASK, HOME_REGENT, HOME_SKY } from "./lobbyArt.js";
import { TurningPicture } from "./TurningPicture.js";

/** A page that stands upright, also a phone with its keyboard up: the sky with the moon lower, behind the heroes (home.css). */
const UPRIGHT = "(max-width: 480px), (max-aspect-ratio: 4/5)";
/** A phone, either way up: everything is drawn small. */
const SMALL = "(max-width: 600px), (max-height: 480px)";

/**
 * Behind the home page: two heroes on the board, under a full moon. Only decoration, so screen readers skip it. It moves with CSS
 * alone, and stands still with the data saver and for anyone who asks for less motion.
 */
export function HomeScene() {
  return (
    <div className={savesData() ? "home__scene home__scene--still" : "home__scene"} aria-hidden="true">
      <TurningPicture of={HOME_SKY} phone={UPRIGHT} className="home__sky" />
      <div className="home__stage">
        <TurningPicture of={HOME_BOARD} phone={SMALL} className="home__table" />
        <i className="home__shade home__shade--left" />
        <i className="home__shade home__shade--right" />
        <span className="home__hero home__hero--left">
          <TurningPicture of={HOME_KEYMASK} phone={SMALL} />
        </span>
        <span className="home__hero home__hero--right">
          <TurningPicture of={HOME_REGENT} phone={SMALL} />
        </span>
        {HOME_DICE.map((die, i) => (
          <img key={i} className={`home__die home__die--${i + 1}`} src={die} alt="" />
        ))}
      </div>
      <div className="home__dusk" />
    </div>
  );
}
