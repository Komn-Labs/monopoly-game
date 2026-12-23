/**
 * The room's house rules in the waiting room (step 7.4; short names and icons
 * since 11.10). The host changes them; everyone else reads them, so all know
 * what the game will start with. Each change goes to the server, which tells
 * the room.
 */
import { MAX_PLAYERS, MIN_PLAYERS, STARTING_CASH_CHOICES, type GameSettings, type Room, type RoomRules } from "@game/shared";
import { formatMoney } from "../game/format.js";
import { RoomIcon, type RoomIconName } from "./RoomIcons.js";
import { Stepper } from "./Stepper.js";

type Switch = { [K in keyof RoomRules]: RoomRules[K] extends boolean ? K : never }[keyof RoomRules];

/** The on/off house rules, in the order they are shown: a short name, and the whole rule for its tooltip. */
export const SWITCHES: readonly { key: Switch; short: string; label: string; icon: RoomIconName }[] = [
  { key: "auctions", short: "Auctions", label: "Auction a property nobody buys", icon: "auctions" },
  { key: "doubleRentOnFullSet", short: "Double rent on full sets", label: "Double rent on a full colour set", icon: "doubleRent" },
  { key: "holidayPot", short: "Holiday pot", label: "Taxes and fees go to a pot on Holiday", icon: "holidayPot" },
  { key: "collectRentInJail", short: "Collect rent in jail", label: "Collect rent while in jail", icon: "jail" },
];

/** A rule's name with its icon; `title`: the whole rule, where the name is short. */
function Name({ icon, text, title }: { icon: RoomIconName; text: string; title?: string }) {
  return (
    <span className="rules__name" title={title}>
      <span className="rules__icon">
        <RoomIcon name={icon} />
      </span>
      <span>{text}</span>
    </span>
  );
}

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
    <section className="room-card rules" aria-labelledby="rules-title">
      <h2 id="rules-title">
        <RoomIcon name="rules" />
        House rules
      </h2>
      {!canChange && <p className="rules__who">{host?.name ?? "The host"} chooses these</p>}
      <div className="rules__row">
        <Name icon="cash" text="Starting cash" />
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
        <Name icon="players" text="Players" />
        {canChange ? (
          <Stepper label="Players" choices={roomSizes(room.seats.length)} value={room.maxPlayers} onPick={(maxPlayers) => onChange({ maxPlayers })} />
        ) : (
          <strong>{room.maxPlayers}</strong>
        )}
      </div>
      {SWITCHES.map(({ key, short, label, icon }) =>
        canChange ? (
          <label key={key} className="rules__row rules__row--switch">
            <Name icon={icon} text={short} title={label} />
            <input type="checkbox" role="switch" className="switch" aria-label={label} checked={settings[key]} onChange={(e) => void onChange({ [key]: e.target.checked })} />
          </label>
        ) : (
          <div key={key} className="rules__row">
            <Name icon={icon} text={short} title={label} />
            <strong>{settings[key] ? "On" : "Off"}</strong>
          </div>
        ),
      )}
    </section>
  );
}

/** The rules in a few words, for the row that opens them on a phone: "$1,500 · 4 players · 3 of 4 on". */
export function rulesSummary(room: Room): string {
  const on = SWITCHES.filter(({ key }) => room.settings[key]).length;
  return `${formatMoney(room.settings.startingCash)} · ${room.maxPlayers} players · ${on} of ${SWITCHES.length} on`;
}
