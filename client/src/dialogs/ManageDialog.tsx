import { useEffect, useState } from "react";
import type { GameAction, GameState, PlayerId } from "@game/shared";
import { formatMoney } from "../game/format.js";
import { manageGroups } from "./manageInfo.js";

interface ManageDialogProps {
  /** What the players see now: it catches up with the engine as events play. */
  view: GameState;
  playerId: PlayerId;
  /** Events are playing: buttons wait until they finish. */
  busy: boolean;
  onAct: (action: GameAction) => void;
  onClose: () => void;
}

/**
 * Build, sell, mortgage and unmortgage: the current player's tiles by colour
 * set, with a button per action. The engine decides which buttons work and
 * says why the others don't. Stays open between actions, so a player can
 * build several houses in a row.
 */
export function ManageDialog({ view, playerId, busy, onAct, onClose }: ManageDialogProps) {
  // Whatever had the focus before (the Manage button), so closing can put it back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => {
    onClose();
    opener?.focus?.();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const player = view.players.find((p) => p.id === playerId);
  if (!player) return null;
  const groups = manageGroups(view, playerId);

  return (
    <div className="dialog-backdrop" onClick={close}>
      <div
        className="dialog manage"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="manage__head">
          <h2 className="manage__title" id="manage-title">
            <span className="turn__dot" style={{ background: player.color }} aria-hidden />
            {player.name}’s properties
          </h2>
          <p className={`manage__cash ${player.cash < 0 ? "manage__cash--negative" : ""}`} aria-live="polite">
            Cash {formatMoney(player.cash)}
          </p>
        </header>

        {groups.length === 0 ? (
          <p className="manage__empty">You don’t own any properties yet.</p>
        ) : (
          <div className="manage__groups">
            {groups.map((group) => (
              <section key={group.title} className="manage__group" aria-label={group.title}>
                <h3 className="manage__group-title">
                  {group.color && <span className="manage__swatch" style={{ background: group.color }} aria-hidden />}
                  {group.title}
                </h3>
                {group.rows.map((row) => (
                  <div key={row.tileIndex} className={`manage__row ${row.mortgaged ? "manage__row--mortgaged" : ""}`}>
                    <span className="manage__name">{row.name}</span>
                    <span className="manage__status">{row.status}</span>
                    <span className="manage__buttons">
                      {row.buttons.map((button) => (
                        <button
                          key={button.action.type}
                          className="manage__button"
                          disabled={busy || !button.enabled}
                          title={button.reason ?? undefined}
                          onClick={() => onAct(button.action)}
                        >
                          {button.label}
                        </button>
                      ))}
                    </span>
                    {row.hint && <span className="manage__hint">{row.hint}</span>}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}

        <p className="manage__help">
          Houses go up and come down evenly across a set. A mortgaged tile charges no rent.
        </p>
        <button className="secondary-button" autoFocus onClick={close}>
          Done
        </button>
      </div>
    </div>
  );
}
