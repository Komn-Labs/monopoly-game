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
are never turned over. Standing still he faces the way play goes from his tile (left along the
bottom, up the left side, right along the top, down the right side), so he sets off at once; sent
back, he turns round first. He rounds each corner while he turns, a quarter at a time, and stopping
on a corner he turns to face his next way. To do something while he waits he turns to face us, does
it, and turns back.

| File | What it holds |
| --- | --- |
| `walk.webp` | His walks and quarter turns: 8 frames by 12 rows |
| `idle.webp` | What he does while he waits: 16 frames by 5 rows; the first frame is how he stands |
| `motions.ts` | Which row is which, his pace, his turns, and the random motions while he waits |
| `trip.ts` | The way to a tile: turning to go, walking, rounding corners |
| `FourWayWalker.tsx` | Vaultor on the board (his frames use the dog's styles, `../dog/dog.css`) |

His coin is the teal coin the crown had, with him in it as the dog sits in its coin; his figure (`themes/city/art/figures/vaultor.webp`) is his wave,
for where a piece has no motions (the turn figure, the police van). The tests are
`motions.test.ts` and `trip.test.ts`.

All his pictures are made from the owner's two packs (256 px frames) by
`python3 vaultor.py <monopoly-game/client/src>`. The packs, the empty teal coin and the script are with the
owner's art, outside this project (`~/monopoly-game-art/new-look/strips/`).
