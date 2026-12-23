# The police van

The van that fetches a player sent to jail from the Go to Jail tile or by a card, in the owner's
pictures (23 December 2026). It drives the shorter way round the board from the Jail to the player,
turns to face you while they get in, and drives back the same way, turning at each corner. To Go to
Jail it goes up the left side seen from behind, turns at Holiday and drives right. The player rides
on the roof: their character alone, as it stands on the board. Other players' pieces on its way step
aside on their tile as it comes and go back once it has passed (`../standing.ts`). It is heard too:
its siren, and an engine that idles while it waits and tyres that screech as a turn starts
(`startVanSound`, `game/sound.ts`).

To watch it, run `npm run dev` and open http://localhost:5173/van.html: send it to any pickup, at full
speed or slowly, and see every picture of the sheet. That page is only for us: it isn't part of the
built game.

| File | What it holds |
| --- | --- |
| `van.webp` | Its pictures: one sheet of square frames, 17 wide |
| `../PoliceVan.tsx` | The van on its tile, and the player on the roof |
| `../../game/policeVan.ts` | The way it drives, and which picture shows on which tile for how long (`vanTrip`) |
| `Preview.tsx` | The page to watch it (`client/van.html`) |

The sheet's rows:

| Row | Frames | What |
| --- | --- | --- |
| 0 `turn` | 17 | A whole turn: from behind (0), its right side (4), the front (8), its left side (12), behind again (16) |
| 1 `right` | 4 | Driving right, seen from the side |
| 2 `left` | 4 | Driving left, seen from the side |
| 3 `down` | 4 | Coming towards you |
| 4 `up` | 4 | Driving away |

Left and right each have two side pictures whose lights differ; they take turns while the van
bounces a little, so it seems to drive with its lights flashing.

A turn plays the frames of row 0 between the two ways, the short way round. Driving right looks like
frame 4 of the turn, left like 12, down like 8 and up like 0 (`TURN_AT`), so a turn starts and ends
without a jump.

To change a picture, change the owner's pictures and make the sheet again:
`python3 van_sheet.py van.webp`. The pictures (`van-drive.png`, 32 frames; `van-turn.png`, the 16
frames of the turn; `van-back-views.png`, whose side views make the left and right rows) and the
script are with the owner's art, outside this project (`new-look/strips/van/`).
