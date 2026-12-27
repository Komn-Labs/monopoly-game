/** One game, opened from Live: its board, what it waits for, and what happened last. It only shows: nothing here can change a game. */
import { BOARD, HOTEL, counted, isOwnable, tileName, wordsOf, type PlayerId } from "@game/shared";
import type { OneRoomAnswer, SeenGame } from "../../../server/src/adminApi.js";
import { owedText } from "../game/debtText.js";
import { sideText } from "../game/describeEvent.js";
import { formatMoney } from "../game/format.js";
import { logEntry } from "../game/log.js";
import { hasStopped } from "./attention.js";
import { Numbers } from "./Charts.js";
import { RoomCard, lasted } from "./LivePage.js";
import { Card, Table } from "./parts.js";
import { Square } from "./Square.js";

const nameIn = (game: SeenGame) => (id: PlayerId | null) => game.players.find((player) => player.id === id)?.name ?? "Someone";
const current = (game: SeenGame) => game.players[game.currentPlayerIndex]!;
/** "12 s ago", "3 min ago". */
const since = (ms: number): string => `${ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : lasted(ms)} ago`;

export function RoomPage({ code, answer: { now, room, game, happened } }: { code: string; answer: OneRoomAnswer }) {
  if (!room) return <p className="admin__card admin__none">{`Room ${code} isn’t open (any more). A room closes when its last player has left.`}</p>;
  if (!game) {
    return (
      <div className="admin__view">
        <p className="admin__card">The game hasn’t started yet. When it does, its board shows here.</p>
        <RoomCard room={room} now={now} opened />
      </div>
    );
  }
  const told = happened.flatMap(({ event, round, at }, i) => {
    const entry = logEntry(event, game, i);
    return entry ? [{ ...entry, round, at }] : [];
  });
  return (
    <div className="admin__view">
      <BoardNow game={game} round={room.game!.round} />
      <div className="admin__column">
        <Card title="Right now">
          <dl className="admin__now">
            {nowOf({ now, room, game }).map(({ what, is, bad }) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd className={bad ? "admin__problem" : undefined}>{is}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <RoomCard room={room} now={now} opened />
      </div>
      <Card title="What happened" says="The last things, the newest first">
        {told.length === 0 ? (
          <p>Nothing yet.</p>
        ) : (
          <ol className="admin__told">
            {told.reverse().map(({ id, text, color, round, at }) => (
              <li key={id}>
                <i style={{ background: color }} />
                <span>{text}</span>
                <small>{at === null ? `Round ${round}` : `Round ${round}, ${since(now - at)}`}</small>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

/** What the game waits for. */
export function waitsFor(game: SeenGame): string {
  if (game.status === "finished") return "Nothing: the game is over";
  const { id, name, inJail } = current(game);
  const { stage } = game.turn;
  if (stage.type === "auction") return `Bids for ${tileName(game, stage.tileIndex)}, until the time is up`;
  const owed = owedText(game, id);
  if (owed) return `${name} to find ${owed}`;
  switch (stage.type) {
    case "awaitingRoll":
      return inJail ? `${name} to roll for doubles, pay the fine or use a card` : `${name} to roll the dice`;
    case "awaitingBuyDecision": {
      const tile = BOARD[stage.tileIndex]!;
      return `${name} to buy ${tileName(game, tile.index)}${isOwnable(tile) ? ` for ${formatMoney(tile.price)}` : ""}, or not`;
    }
    case "awaitingTaxChoice":
      return `${name} to choose how to pay ${tileName(game, stage.tileIndex)}`;
    case "awaitingEndTurn":
      return `${name} to end the turn`;
  }
}

interface Fact {
  what: string;
  is: string;
  bad?: boolean;
}

/** The facts of this moment, in words. */
export function nowOf({ now, room, game }: Pick<OneRoomAnswer, "now"> & { room: NonNullable<OneRoomAnswer["room"]>; game: SeenGame }): Fact[] {
  const name = nameIn(game);
  const { stage } = game.turn;
  const { movedAt } = room.game!;
  const turn = room.players.find(({ playing }) => playing?.turn);
  const facts: Fact[] = [game.status === "finished" ? { what: "Won by", is: name(game.winnerId) } : { what: "Turn of", is: `${current(game).name}${turn && !turn.bot && !turn.here ? ", who is away" : ""}` }, { what: "The game waits for", is: waitsFor(game) }];
  const stopped = hasStopped(room.game!, now);
  facts.push({ what: "Last move", is: movedAt === null ? "Not known: the server has started again since" : `${since(now - movedAt)}${stopped ? ": the game has stopped" : ""}`, bad: stopped });
  if (stage.type === "auction") {
    const tile = BOARD[stage.tileIndex]!;
    facts.push({ what: "For sale", is: `${tileName(game, tile.index)}${isOwnable(tile) ? `, normal price ${formatMoney(tile.price)}` : ""}` });
    facts.push({ what: "Highest bid", is: stage.highBidderId === null ? "None yet" : `${formatMoney(stage.highBid)} by ${name(stage.highBidderId)}` });
  }
  for (const [i, { from, to, give, get }] of game.offers.entries()) {
    facts.push({ what: game.offers.length > 1 ? `Trade waiting (${i + 1})` : "Trade waiting", is: `${name(from)} offers ${name(to)} ${sideText(give, game)} for ${sideText(get, game)}` });
  }
  if (game.kick) facts.push({ what: "Vote to kick", is: `${name(game.kick.playerId)}, agreed by ${game.kick.votes.length}` });
  if (game.settings.holidayPot) facts.push({ what: "Holiday pot", is: formatMoney(game.holidayPot) });
  return facts;
}

const buildingsWords = (game: SeenGame, buildings: number): string => (buildings === HOTEL ? wordsOf(game).hotel.a : counted(buildings, wordsOf(game).house));
/** "3 houses", "mortgaged"; empty: nothing on it. */
const onIt = (game: SeenGame, { buildings, mortgaged }: SeenGame["properties"][number]): string => (mortgaged ? "mortgaged" : buildings > 0 ? buildingsWords(game, buildings) : "");
const list = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The board: who owns what, what stands on it, and who is where. */
export function BoardNow({ game, round }: { game: SeenGame; round: number }) {
  const name = nameIn(game);
  const color = (id: PlayerId) => game.players.find((player) => player.id === id)?.color;
  const here = (index: number) => game.players.filter((player) => player.position === index && !player.bankrupt);
  const owned = BOARD.flatMap(({ index }) => {
    const property = game.properties[index];
    return property?.owner ? [{ index, owner: property.owner, on: onIt(game, property) }] : [];
  });
  return (
    <Card size={6} title="The board" says="A strip in a player’s colour: they own it. 1 to 4 are houses, H is a hotel, M is mortgaged.">
      <Square
        name={(index) => tileName(game, index)}
        says={`The board in round ${round}: ${owned.length} tiles are owned. Who owns what is in the table.`}
        cell={(index) => {
          const property = game.properties[index];
          const pieces = here(index);
          return {
            strip: property?.owner ? color(property.owner) : undefined,
            says: [
              ...(property ? [property.owner ? [`${name(property.owner)} owns it`, onIt(game, property)].filter(Boolean).join(", ") : "Nobody owns it"] : []),
              ...(pieces.length > 0 ? [`${list(pieces.map((player) => player.name))} ${pieces.length === 1 ? "is" : "are"} here`] : []),
            ],
            inside: (
              <>
                {property && (property.mortgaged || property.buildings > 0) && <u>{property.mortgaged ? "M" : property.buildings === HOTEL ? "H" : property.buildings}</u>}
                {pieces.length > 0 && (
                  <em>
                    {pieces.map((player) => (
                      <b key={player.id} style={{ background: player.color }} />
                    ))}
                  </em>
                )}
              </>
            ),
          };
        }}
      >
        <h3>{`Round ${round}`}</h3>
        <p>{game.status === "finished" ? `${name(game.winnerId)} won` : `${current(game).name}’s turn`}</p>
      </Square>
      <Numbers>
        {owned.length === 0 && <p>Nobody owns a tile yet.</p>}
        <Table heads={["Tile", "Owner", "On it"]} rows={owned.map(({ index, owner, on }) => ({ key: String(index), cells: [tileName(game, index), name(owner), on || "–"] }))} />
        <p>{`Pieces: ${game.players.filter((player) => !player.bankrupt).map((player) => `${player.name} on ${tileName(game, player.position)}`).join(", ")}.`}</p>
      </Numbers>
    </Card>
  );
}
