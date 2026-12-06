import { useEffect, useState } from "react";
import { Board } from "./board/Board.js";
import { Dice } from "./game/Dice.js";
import { useDemoGame } from "./game/useDemoGame.js";
import { socket } from "./socket.js";

export function App() {
  const [connected, setConnected] = useState(socket.connected);
  const { players, currentPlayer, dice, phase, log, roll } = useDemoGame();

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    // The socket may have connected before these listeners were added.
    setConnected(socket.connected);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, []);

  return (
    <main className="app">
      <Board players={players} currentPlayerId={currentPlayer?.id}>
        <h1 className="board__title">Board Game</h1>

        {currentPlayer && (
          <p className="turn">
            <span className="turn__dot" style={{ background: currentPlayer.color }} />
            <span>
              <strong>{currentPlayer.name}</strong>’s turn · ${currentPlayer.cash}
            </span>
          </p>
        )}

        <Dice dice={dice} rolling={phase === "rolling"} />

        <button
          className="roll-button"
          onClick={roll}
          disabled={phase !== "idle"}
          style={{ background: currentPlayer?.color }}
        >
          {phase === "idle" ? "Roll dice" : phase === "rolling" ? "Rolling…" : "Moving…"}
        </button>

        <ol className="log" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id}>
              <span className="log__dot" style={{ background: entry.color }} />
              {entry.text}
            </li>
          ))}
        </ol>

        <p className={`status ${connected ? "status--ok" : "status--bad"}`}>
          ● Server {connected ? "connected" : "disconnected"}
        </p>
      </Board>
    </main>
  );
}
