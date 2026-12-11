import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import { DEV_VERSION } from "@game/shared";
import { handleConnections, type GameServer } from "./connections.js";
import { parseOrigins } from "./origins.js";
import { RoomStore } from "./rooms.js";
import { Signer } from "./signing.js";

const PORT = Number(process.env.PORT ?? 3001);
// A built server has its game version (tsup.config.ts); `tsx` in development has none.
declare const __GAME_VERSION__: string | undefined;
const version = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;

// The page is hosted apart (SPEC.md Part 2, D), so the server names the page's address(es), comma-separated.
// In development the Vite dev server proxies /socket.io here, so none is needed.
const clientOrigins = parseOrigins(process.env.CLIENT_ORIGIN);
if (!clientOrigins && version !== DEV_VERSION) {
  console.warn("CLIENT_ORIGIN is not set: only a page on this server's own address can connect. Set it to the page's address.");
}

const app = express();
// Answers the keep-awake ping and monitoring (SPEC.md Part 2, D): which game version is running.
app.get("/health", (_req, res) => {
  res.json({ ok: true, version });
});

const httpServer = createServer(app);
const io: GameServer = new Server(httpServer, {
  cors: clientOrigins ? { origin: clientOrigins } : undefined,
  // The largest thing a browser may send is its copy of a long game, or a 400 KB recording.
  maxHttpBufferSize: 5_000_000,
});
// With MOVE_KEY set, moves are signed and seat tokens derived from it, so a game can be restored after a
// restart only from copies this server made (signing.ts). Without it (development) copies are trusted.
const moveKey = process.env.MOVE_KEY;
if (!moveKey) console.warn("MOVE_KEY is not set: after a restart, copies of a game are trusted as they are. Set it in production.");
else if (moveKey.length < 16) throw new Error("MOVE_KEY must be at least 16 characters");
handleConnections(io, new RoomStore({ signer: moveKey ? new Signer(moveKey) : undefined }), { version });

httpServer.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
});
