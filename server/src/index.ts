import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import { DEV_VERSION } from "@game/shared";
import { handleConnections, type GameServer } from "./connections.js";
import { RoomStore } from "./rooms.js";

const PORT = Number(process.env.PORT ?? 3001);
// In development the Vite dev server proxies /socket.io here, so no CORS is needed.
// In production set CLIENT_ORIGIN if the client is hosted on a different domain.
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const httpServer = createServer(app);
const io: GameServer = new Server(httpServer, {
  cors: CLIENT_ORIGIN ? { origin: CLIENT_ORIGIN } : undefined,
});
// A built server has its game version (tsup.config.ts); `tsx` in development has none.
declare const __GAME_VERSION__: string | undefined;
const version = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : DEV_VERSION;
handleConnections(io, new RoomStore(), { version });

httpServer.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
});
