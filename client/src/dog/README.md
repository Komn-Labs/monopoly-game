# The dog

Everything about how the dog moves on the board, in the Model city theme. The cat moves in the same
way and uses all of this with its own pictures (`../cat/`). Vaultor and Vesper are drawn another way, facing
the four ways, and share code of their own (`../fourWays/`), but use `dog.css`, `playTrip` and the page to watch
them (`vaultor.html`, `vesper.html`). To watch it, run
`npm run dev` and open http://localhost:5173/dog.html. That page is only for us: it isn't part of
the built game.

| File | What it holds |
| --- | --- |
| `dog.webp` | Its pictures: one sheet, a row of 8 frames for each motion |
| `motions.ts` | The motions, their speed, and the random ones while it waits (`groom` is the dog scratching its ear) |
| `trip.ts` | The way to a tile: standing up, walking (up to 4 tiles) or running, rounding corners |
| `Walker.tsx`, `dog.css` | The dog on the page |
| `Preview.tsx` | The page to watch it, or the cat |

Along the bottom and the top it is seen from the side, up the left side from behind, and down the
right side from the front. The tests are `motions.test.ts` and `trip.test.ts`.

To change a picture, replace its strip (8 frames of 256 px) and make the sheet again. The strips and
the script that does it (`motions.py`) are with the owner's art, outside this project.
