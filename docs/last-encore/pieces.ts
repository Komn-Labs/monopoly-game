/** Makes the pieces' coins and strips of frames from their drawings (step 10.7): `npx tsx docs/last-encore/pieces.ts`. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PIECES, PIECE_NAMES, coinsOf, figureOf } from "../../client/src/themes/lastEncore/pieceArt.js";

const ART = new URL("../../client/src/themes/lastEncore/art/", import.meta.url);
for (const folder of ["coins", "figures"]) mkdirSync(new URL(folder, ART), { recursive: true });
for (const name of PIECE_NAMES) {
  const art = readFileSync(new URL(`pieces/${PIECES[name].art}.svg`, ART), "utf8");
  const { whole, empty, jumping } = coinsOf(name, art);
  for (const [file, svg] of [[`coins/coin-${name}`, whole], [`coins/empty-${name}`, empty], [`coins/pop-${name}`, jumping], [`figures/${name}`, figureOf(name, art)]] as const) {
    writeFileSync(new URL(`${file}.svg`, ART), svg);
  }
}
console.log(`${PIECE_NAMES.length} pieces: ${PIECE_NAMES.length * 4} pictures in client/src/themes/lastEncore/art/`);
