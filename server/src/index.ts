import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@game/shared";

const PORT = Number(process.env.PORT ?? 3001);
// In development the Vite dev server proxies /socket.io here, so no CORS is needed.
// In production set CLIENT_ORIGIN if the client is hosted on a different domain.
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: CLIENT_ORIGIN ? { origin: CLIENT_ORIGIN } : undefined,
});

io.on("connection", (socket) => {
  console.log(`connected: ${socket.id}`);

  socket.on("ping", () => {
    socket.emit("pong", Date.now());
  });

  socket.on("disconnect", () => {
    console.log(`disconnected: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
});
