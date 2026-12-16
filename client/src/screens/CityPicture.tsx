import { CITY_PICTURE } from "./lobbyArt.js";

/** The big picture beside the home and invite pages' forms. */
export function CityPicture() {
  return (
    <div className="front__city">
      <img
        src={CITY_PICTURE}
        width={1760}
        height={1253}
        alt="A toy city on a game board: the dog, the cat, the car and the rocket stand among towers and little houses, with two dice by the fountain"
      />
    </div>
  );
}
