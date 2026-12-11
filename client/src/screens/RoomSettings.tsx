/**
 * The room's house rules in the waiting room (step 7.4). The host changes
 * them; everyone else sees the same controls, shut, so all know what the game
 * will start with. Each change goes to the server, which tells the room.
 */
import { MAX_PLAYERS, MIN_PLAYERS, STARTING_CASH_CHOICES, type GameSettings, type Room, type RoomRules } from "@game/shared";
import { formatMoney } from "../game/format.js";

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
  onChange: (change: Partial<GameSettings>) => void;
}

export function RoomSettings({ room, canChange, onChange }: RoomSettingsProps) {
  const { settings } = room;
  const fewest = Math.max(MIN_PLAYERS, room.seats.length);
  return (
    <fieldset className="room-settings" disabled={!canChange}>
      <legend>House rules</legend>
      {!canChange && <p className="online__note">The host chooses these.</p>}
      <div className="online__row">
        <label className="online__field">
          Starting cash
          <select value={settings.startingCash} onChange={(e) => onChange({ startingCash: Number(e.target.value) })}>
            {STARTING_CASH_CHOICES.map((cash) => (
              <option key={cash} value={cash}>
                {formatMoney(cash)}
              </option>
            ))}
          </select>
        </label>
        <label className="online__field">
          Players
          <select value={room.maxPlayers} onChange={(e) => onChange({ maxPlayers: Number(e.target.value) })}>
            {Array.from({ length: MAX_PLAYERS - fewest + 1 }, (_, i) => fewest + i).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {SWITCHES.map(({ key, label }) => (
        <label key={key} className="room-settings__switch">
          <input type="checkbox" checked={settings[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
