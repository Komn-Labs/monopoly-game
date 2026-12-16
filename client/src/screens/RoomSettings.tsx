/**
 * The room's house rules in the waiting room (step 7.4). The host changes
 * them; everyone else reads them, so all know what the game will start with.
 * Each change goes to the server, which tells the room.
 */
import { MAX_PLAYERS, MIN_PLAYERS, STARTING_CASH_CHOICES, type GameSettings, type Room, type RoomRules } from "@game/shared";
import { formatMoney } from "../game/format.js";
import { Stepper } from "./Stepper.js";

type Switch = { [K in keyof RoomRules]: RoomRules[K] extends boolean ? K : never }[keyof RoomRules];

/** The on/off house rules, in the order they are shown. */
export const SWITCHES: readonly { key: Switch; label: string }[] = [
  { key: "auctions", label: "Auction a property nobody buys" },
  { key: "doubleRentOnFullSet", label: "Double rent on a full colour set" },
  { key: "holidayPot", label: "Taxes and fees go to a pot on Holiday" },
  { key: "collectRentInJail", label: "Collect rent while in jail" },
];

interface RoomSettingsProps {
  room: Room;
  /** Only the host may change them. */
  canChange: boolean;
  onChange: (change: Partial<GameSettings>) => Promise<void>;
}

/** How many players the room can be set to take: never fewer than are in it. */
export function roomSizes(seated: number): number[] {
  const fewest = Math.max(MIN_PLAYERS, seated);
  return Array.from({ length: MAX_PLAYERS - fewest + 1 }, (_, i) => fewest + i);
}

export function RoomSettings({ room, canChange, onChange }: RoomSettingsProps) {
  const { settings } = room;
  const host = room.seats.find((seat) => seat.id === room.hostId);
  return (
    <section className="sheet rules" aria-labelledby="rules-title">
      <div className="sheet__head">
        <h2 id="rules-title">House rules</h2>
        {!canChange && <span className="rules__who">{host?.name ?? "The host"} chooses these</span>}
      </div>
      <div className="rules__row">
        <span>Starting cash</span>
        {canChange ? (
          <Stepper
            label="Starting cash"
            choices={STARTING_CASH_CHOICES}
            value={settings.startingCash}
            format={formatMoney}
            onPick={(startingCash) => onChange({ startingCash })}
          />
        ) : (
          <strong>{formatMoney(settings.startingCash)}</strong>
        )}
      </div>
      <div className="rules__row">
        <span>Players</span>
        {canChange ? (
          <Stepper label="Players" choices={roomSizes(room.seats.length)} value={room.maxPlayers} onPick={(maxPlayers) => onChange({ maxPlayers })} />
        ) : (
          <strong>{room.maxPlayers}</strong>
        )}
      </div>
      {SWITCHES.map(({ key, label }) =>
        canChange ? (
          <label key={key} className="rules__row rules__row--switch">
            <span>{label}</span>
            <input type="checkbox" role="switch" className="switch" checked={settings[key]} onChange={(e) => void onChange({ [key]: e.target.checked })} />
          </label>
        ) : (
          <div key={key} className="rules__row">
            <span>{label}</span>
            <strong>{settings[key] ? "On" : "Off"}</strong>
          </div>
        ),
      )}
    </section>
  );
}
