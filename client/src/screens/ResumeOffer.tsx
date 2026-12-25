import type { OnlineLobby } from "../game/useOnlineGame.js";

/**
 * "Go back to your game": a seat this browser had in a tab that was closed (seatKeeper.ts).
 * Nothing takes the seat by itself: the player asks, so a tab opened for a second player stays a
 * second player. On an invite page it shows only for that room's own seat.
 */
export function ResumeOffer({ lobby, code }: { lobby: OnlineLobby; code?: string }) {
  const seat = lobby.resumable;
  if (!seat || lobby.comingBack || (code !== undefined && seat.code !== code)) return null;
  return (
    <section className="resume-offer" aria-label="Your game">
      <p>
        <strong>{seat.started ? "Your game is still going." : "Your room is still waiting."}</strong>{" "}
        {seat.name ? `You were ${seat.name} in room ` : "You were in room "}
        <span className="room-code">{seat.code}</span>.
      </p>
      <div className="resume-offer__buttons">
        <button type="button" className="dark-button" disabled={!lobby.connected} onClick={() => void lobby.resume()}>
          Go back to your game
        </button>
        <button type="button" className="text-button" onClick={lobby.forgetResumable}>
          No thanks
        </button>
      </div>
    </section>
  );
}
