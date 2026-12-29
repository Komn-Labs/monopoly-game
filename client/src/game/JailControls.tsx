import { actionRejection, getCurrentPlayer, wordsOf, type TurnActionType, type GameState } from "@game/shared";
import { actionLabel, jailPrompt } from "./actionLabels.js";

interface JailControlsProps {
  /** The engine's state, with the current player in jail and about to roll. */
  state: GameState;
  available: TurnActionType[];
  /** The connection is lost: nothing can be pressed. */
  offline?: boolean;
  onAct: (type: TurnActionType) => void;
}

/**
 * A jailed player's choices: roll for doubles, pay the fine, or use a card.
 * The buttons come from `available`; paying the fine stays visible when it
 * isn't allowed, with the engine's reason.
 */
export function JailControls({ state, available, offline = false, onAct }: JailControlsProps) {
  const player = getCurrentPlayer(state);
  const canPay = available.includes("payJailFine");
  const whyNotPay = canPay ? null : actionRejection(state, player.id, { type: "payJailFine" })?.reason;
  const choices: TurnActionType[] = ["roll", "payJailFine", "useJailCard"];

  return (
    <div className="jail-panel" role="group" aria-labelledby="jail-panel-title">
      <p className="jail-panel__title" id="jail-panel-title">
        <span aria-hidden>⛓️ </span>
        <strong>{player.name}</strong> is in {wordsOf(state).jail.place}
      </p>
      <p className="jail-panel__prompt">{jailPrompt(player, state)}</p>
      <div className="actions">
        {choices
          .filter((type) => available.includes(type) || type === "payJailFine")
          .map((type) => (
            <button
              key={type}
              className="roll-button"
              style={{ background: player.color }}
              disabled={offline || !available.includes(type)}
              onClick={() => onAct(type)}
            >
              {actionLabel(type, state)}
            </button>
          ))}
      </div>
      {whyNotPay && <p className="jail-panel__reason">{whyNotPay}</p>}
    </div>
  );
}
