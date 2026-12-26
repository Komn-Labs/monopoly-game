/**
 * The public rooms for the home page: asked from the server when the page
 * opens and again every few seconds (the server has no push for the list; its
 * limit is one request every 2 seconds). Stops while the connection is down,
 * and while the page is hidden: each request counts toward the server's free
 * daily allowance (SPEC.md Part 2, D).
 */
import { useCallback, useEffect, useState } from "react";
import type { RoomListing } from "@game/shared";
import { socket } from "../socket.js";

export const ROOM_LIST_REFRESH_MS = 5000;

export interface RoomList {
  /** The listed rooms, open ones first; null until the first answer. */
  rooms: RoomListing[] | null;
  /** Why the last request failed, or null. */
  problem: string | null;
  /** Ask again now. */
  refresh: () => Promise<RoomListing[]>;
}

export function useRoomList(connected: boolean): RoomList {
  const [rooms, setRooms] = useState<RoomListing[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<RoomListing[]> => {
    try {
      const reply = await socket.emitWithAck("rooms:list");
      if (!reply.ok) {
        setProblem(reply.error.message);
        return [];
      }
      setRooms(reply.rooms);
      setProblem(null);
      return reply.rooms;
    } catch (error) {
      // The connection going while the list was asked for is nothing wrong with the game: it is asked for again.
      if (socket.connected) console.error(error);
      setProblem("Couldn't get the list of rooms");
      return [];
    }
  }, []);

  useEffect(() => {
    if (!connected) return;
    void refresh();
    const refreshIfSeen = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(refreshIfSeen, ROOM_LIST_REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfSeen);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfSeen);
    };
  }, [connected, refresh]);

  return { rooms, problem, refresh };
}
