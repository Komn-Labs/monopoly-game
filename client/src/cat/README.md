# The cat

The cat moves on the board as the dog does, in the Model city theme: it sits, stands up, walks up to 4
tiles or runs further, turns on the corners and sits down. While it waits it licks its paw, tilts its
head or yawns, at random. To watch it, run `npm run dev` and open http://localhost:5173/cat.html. That
page is only for us: it isn't part of the built game.

Only its pictures are here: `cat.webp`, one sheet with a row of 8 frames for each motion, in the same
order as the dog's. The code they share is in [`../dog/`](../dog/README.md).

To change a picture, replace its strip (8 frames of 256 px) and make the sheet again:
`python3 motions.py cat cat.webp`. The strips and the script are with the owner's art, outside this
project.
