/**
 * Runs an online game in this browser (SPEC.md Part 2, C). The server keeps
 * the room and passes on every move, numbered and with a random value; this
 * browser runs the game itself: it starts it from `game:started` and applies
 * each `game:move` with `applyMove`, in order, so every browser has the same
 * game. The events are played with `usePlayback`, as in a local game, and the
 * game screen gets the same `GamePlaying`, with `me` set to this browser's seat.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  actionRejection,
  availableActions,
  getCurrentPlayer,
  isTurnActionType,
  startOnlineGame,
  type GameAction,
  type GameSettings,
  type Joined,
  type Move,
  type OfferLook,
  type PlayerId,
  type Reply,
  type Room,
  type RoomVisibility,
  type TurnActionType,
} from "@game/shared";
import { socket } from "../socket.js";
import type { GamePlaying } from "./gamePlaying.js";
import { receiveMove, type Truth } from "./onlineMoves.js";
import { startingLog } from "./log.js";
import { AUCTION_MS, usePlayback } from "./usePlayback.js";

/** Not in a room yet: create one or join one by its code. */
export interface OnlineLobby {
  status: "lobby";
  connected: boolean;
  error: string | null;
  create: (name: string, maxPlayers: number, visibility: RoomVisibility) => Promise<void>;
  join: (code: string, name: string) => Promise<void>;
}

/** In a room, waiting for the host to start the game. */
export interface OnlineWaiting {
  status: "waiting";
  room: Room;
  me: PlayerId;
  error: string | null;
  /** Host only: start the game with these changes to the default settings. */
  start: (settings: Partial<GameSettings>) => Promise<void>;
  leave: () => void;
}

export type OnlineGame = OnlineLobby | OnlineWaiting | GamePlaying;

export function useOnlineGame(): OnlineGame {
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState<Room | null>(null);
  const [me, setMe] = useState<PlayerId | null>(null);
  const [truth, setTruth] = useState<Truth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gameNumber, setGameNumber] = useState(0);
  const [looking, setLooking] = useState<Record<PlayerId, number>>({});
  const playback = usePlayback(null, () => []);
  const { view, busy, enqueue, reset } = playback;

  // Refs give the socket handlers the current values.
  const truthRef = useRef<Truth | null>(null);
  const meRef = useRef<PlayerId | null>(null);
  meRef.current = me;

  /** Back to the lobby: no room, no game. */
  const leaveRoom = useCallback(
    (why: string | null) => {
      truthRef.current = null;
      setTruth(null);
      setRoom(null);
      setMe(null);
      reset(null, []);
      setError(why);
    },
    [reset],
  );

  useEffect(() => {
    const onConnect = () => setConnected(true);
    // Until rejoining exists (step 6.5), the server gives up a dropped player's seat.
    const onDisconnect = () => {
      setConnected(false);
      if (meRef.current) leaveRoom("The connection to the server was lost, and with it your seat");
    };
    const onRoom = (updated: Room) => setRoom(updated);
    const onStarted = (start: Parameters<typeof startOnlineGame>[0]) => {
      const state = startOnlineGame(start);
      truthRef.current = { state, seq: 0 };
      setTruth(truthRef.current);
      setLooking({});
      setGameNumber((n) => n + 1);
      reset(state, startingLog(state));
      setError(null);
    };
    const onMove = (move: Move) => {
      const current = truthRef.current;
      if (!current) return;
      const received = receiveMove(current, move, meRef.current);
      if (received.kind === "outOfStep") {
        console.error(received.message);
        setError("This game is out of step with the server; please leave and join again");
        return;
      }
      truthRef.current = received.truth;
      setTruth(received.truth);
      if (received.kind === "applied") enqueue(current.state, received.events, received.truth.state);
      else if (received.mine) setError(received.reason);
    };
    const onLooking = ({ playerId, offerId }: OfferLook) =>
      setLooking((old) => {
        const next = { ...old };
        if (offerId === null) delete next[playerId];
        else next[playerId] = offerId;
        return next;
      });
    socket.on("connect", onConnect);
    socket.on("offer:looking", onLooking);
    socket.on("disconnect", onDisconnect);
    socket.on("room:updated", onRoom);
    socket.on("game:started", onStarted);
    socket.on("game:move", onMove);
    setConnected(socket.connected);
    return () => {
      socket.off("connect", onConnect);
      socket.off("offer:looking", onLooking);
      socket.off("disconnect", onDisconnect);
      socket.off("room:updated", onRoom);
      socket.off("game:started", onStarted);
      socket.off("game:move", onMove);
    };
  }, [enqueue, leaveRoom, reset]);

  const seatIn = useCallback(async (request: Promise<Reply<Joined>>) => {
    const reply = await request;
    if (!reply.ok) {
      setError(reply.error.message);
      return;
    }
    setError(null);
    setRoom(reply.room);
    setMe(reply.seatId);
  }, []);

  const create = useCallback(
    (name: string, maxPlayers: number, visibility: RoomVisibility) =>
      seatIn(socket.emitWithAck("room:create", { name, maxPlayers, visibility })),
    [seatIn],
  );
  const join = useCallback((code: string, name: string) => seatIn(socket.emitWithAck("room:join", { code, name })), [seatIn]);

  const start = useCallback(async (settings: Partial<GameSettings>) => {
    const reply = await socket.emitWithAck("game:start", { settings });
    if (!reply.ok) setError(reply.error.message);
  }, []);

  const leave = useCallback(() => {
    void socket.emitWithAck("room:leave");
    leaveRoom(null);
  }, [leaveRoom]);

  /** Send a move for this browser's player. The rules are asked first, to explain a refusal at once. */
  const act = useCallback(async (request: TurnActionType | GameAction) => {
    const action: GameAction = typeof request === "string" ? { type: request } : request;
    const current = truthRef.current;
    const player = meRef.current;
    if (!current || !player) return;
    const refused = actionRejection(current.state, player, action);
    if (refused) {
      setError(refused.reason);
      return;
    }
    setError(null);
    const reply = await socket.emitWithAck("game:move", { action });
    if (!reply.ok) setError(reply.error.message);
  }, []);

  // Which offer this player has open, sent only when it changes.
  const lookingAt = useRef<number | null>(null);
  const lookAt = useCallback((offerId: number | null) => {
    if (lookingAt.current === offerId) return;
    lookingAt.current = offerId;
    socket.emit("offer:looking", { offerId });
  }, []);

  // The auction countdown. The engine has no clock, so one browser must close the auction: the
  // host's, AUCTION_MS after the auction opens or the last bid. (Who should run it is an open
  // question, SPEC.md Part 2, G1.)
  const actRef = useRef(act);
  actRef.current = act;
  const stage = truth?.state.turn.stage;
  const isHost = room !== null && me !== null && room.hostId === me;
  const auctionKey = isHost && stage?.type === "auction" && !busy ? `${stage.tileIndex}:${stage.highBid}:${stage.highBidderId}` : null;
  useEffect(() => {
    if (!auctionKey) return;
    const timer = setTimeout(() => void actRef.current({ type: "closeAuction" }), AUCTION_MS);
    return () => clearTimeout(timer);
  }, [auctionKey]);

  if (!room || !me) return { status: "lobby", connected, error, create, join };
  if (!truth || !view) return { status: "waiting", room, me, error, start, leave };

  const state = truth.state;
  const available = busy ? [] : availableActions(state, getCurrentPlayer(state).id).filter(isTurnActionType);
  return {
    status: "playing",
    me,
    state,
    view,
    dice: playback.dice,
    rolling: playback.rolling,
    busy,
    available,
    log: playback.log,
    gameNumber,
    celebrate: playback.celebrate,
    endCelebration: playback.endCelebration,
    error,
    seed: null,
    card: playback.card,
    van: playback.van,
    dismissCard: playback.dismissCard,
    news: playback.news,
    dismissNews: playback.dismissNews,
    act,
    leaveGame: leave,
    looking,
    lookAt,
  };
}
