# Vesper

Vesper is the piece of the black colour, in the Model city theme: a fox mage in a green and gold robe,
with a floating lantern. She took the fox's place on 23 December 2026. She is tall and stately (the
owner): she stands 1.15 times as tall as the other pieces and walks unhurried, a step a tile (320 ms
along the bottom and top, 400 ms up and down the sides, slower there as for Vaultor because legs walking
towards us or away show less). She never stomps, and jumps out of her coin as the other pieces do.

She sounds like a spy, with a bad feeling (the owner): as she sets off, two low notes a semitone apart
with the tritone over them and a cold breath (`creepStart`), then a soft plucked bass note a tile, so that
her steps play a creeping tune in E minor, over and over: E, G, B flat, A (`creep1` to `creep4`, in
`game/sounds.ts`; which she plays is in `themes/city/look.tsx`). To watch and hear her, run `npm run dev`
and open http://localhost:5173/vesper.html. That page is only for us: it isn't part of the built game.

She is drawn facing each of the four ways, as Vaultor is, and uses the same code (`../fourWays/`).
Standing still she faces us, so she turns to her way before she sets off (480 ms a quarter turn) and,
once there, turns back round to face us. Unlike Vaultor she rounds a corner **in stride**, as her pack
says: her walk on to frame 17, the 8 frames of her turn at 25 a second, then her new walk from frame
2, all along one curve over the corner tile to the one after it. So that no frame is skipped, the
tile before a corner always starts on frame 0 (`../fourWays/trip.ts`). Every 3 to 6 seconds while she
waits she sways her lantern, facing us.

| File | What it holds |
| --- | --- |
| `walk.webp` | Her four walks (20 frames each), then her eight quarter turns (8 frames each, in the first 8 columns): 20 by 12 |
| `idle.webp` | Her lantern sway: 20 frames by 1 row; the first frame is how she stands |
| `cast.ts` | Which row is which, her pace, how she rounds corners, and what she does while she waits |
| `cast.test.ts` | Her rows, and her way round the board with the shared code |

Her coin is the fox's black coin, with her in it; her figure (`themes/city/art/figures/vesper.webp`) is
her lantern sway, for where a piece has no motions (the turn figure, the police van).

All her pictures are made from the owner's pack VesperCorners (256 px frames, feet at 128, 235) by
`python3 vesper.py <monopoly-game/client/src>`. The pack, the empty black coin and the script are with
the owner's art, outside this project (`~/monopoly-game-art/new-look/strips/`).
