# Vaultor

Vaultor is the piece of the teal colour, in the Model city theme (he took the crown's place on
23 December 2026). He is big and slow: he stands a third taller than the other pieces, never runs,
walks a step a tile (360 ms along the bottom and top, 450 ms up and down the sides) with a giant's stomp: each footfall shakes him and sounds low ("stomp"),
and waits 5 to 10 seconds between the things he does while
he waits: he looks around, waves, flips a coin or bows, at random. He is too heavy to jump: not the
pack's happy hop, no bounce when his turn comes or when he arrives, and he rises slowly out of his
coin and lands heavily on his stand instead of springing. To watch him, run
`npm run dev` and open http://localhost:5173/vaultor.html. That page is only for us: it isn't part
of the built game.

Each tile is one step, from one foot coming down to the other (frames 0 and 4 of a walk, where the
stomp is); his walk starts again on each tile on the right foot, so it never drifts from the tiles. A
step onto or off the Jail tile takes twice as long: a visitor stands in its far corner. He never
stands over the board's edge.

Unlike the dog and the cat, he is drawn facing each of the four ways on the screen, so his pictures
are never turned over. He turns slowly, a quarter at a time (960 ms on the spot). Standing still he
faces us, so before he sets off he turns to his way (left along the bottom, up the left side, right
along the top; down the right side he already faces it). He rounds each corner while he turns, a
quarter of a turn over two tiles, slower than walking them. Once there he turns on round to face us;
stopping on a corner he first turns to face his next way (at the Jail: left, then up, then round to
us). What he does while he waits is drawn facing us.

| File | What it holds |
| --- | --- |
| `walk.webp` | His walks and quarter turns: 8 frames by 12 rows |
| `idle.webp` | What he does while he waits: 16 frames by 4 rows (no happy hop); the first frame is how he stands |
| `cast.ts` | Which row is which, his pace, how he rounds corners, and what he does while he waits |

The code that plays him is shared with Vesper (`../vesper/`), in `../fourWays/`: `cast.ts` (what a
character drawn four ways is made of, its turns, the random motions while it waits), `trip.ts` (the way
to a tile: turning to go, walking, rounding corners) and `FourWayWalker.tsx` (it on the board; its frames
use the dog's styles, `../dog/dog.css`).

His coin is the teal coin the crown had, with him in it as the dog sits in its coin; his figure (`themes/city/art/figures/vaultor.webp`) is his wave,
for where a piece has no motions (the turn figure, the police van). The tests are
`motions.test.ts` and `trip.test.ts` (his cast with the shared code).

All his pictures are made from the owner's two packs (256 px frames) by
`python3 vaultor.py <monopoly-game/client/src>`. The packs, the empty teal coin and the script are with the
owner's art, outside this project (`~/monopoly-game-art/new-look/strips/`).
