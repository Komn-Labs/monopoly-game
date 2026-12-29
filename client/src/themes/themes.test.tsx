/** Every theme has all its pictures, and choosing one changes the board, pieces, buildings and cards. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOARD, CARDS, DEFAULT_SETTINGS, HOTEL, OFFERED_THEMES, PLAYER_COLORS, THEMES, WORDS, createGame, isOwnable, plainTileName, tileNamed, type CardDeck, type OwnableTile, type ThemeId } from "@game/shared";
import { Board } from "../board/Board.js";
import { TOKENS } from "../board/PlayerToken.js";
import { planTrip } from "../dog/trip.js";
import { PlaceCard, rentLines } from "../dialogs/PlaceCard.js";
import { rentRows } from "../dialogs/tileInfo.js";
import { vanTrip, type VanStep } from "../game/policeVan.js";
import { ColorPicker } from "../screens/ColorPicker.js";
import { ThemePicker } from "../screens/ThemePicker.js";
import { paintingFile, paintingOf } from "./kingdom/places.js";
import { cardFrame } from "./city/CardArt.js";
import { iconName } from "./city/CityIcon.js";
import { ICONS } from "./city/icons.js";
import { themesToPick } from "./pickable.js";
import { LOOKS, LookOf } from "./ThemeRoot.js";

const draw = (theme: ThemeId, what: ReactElement) => renderToStaticMarkup(<LookOf theme={theme}>{what}</LookOf>);
const tile = (name: string) => BOARD[tileNamed(name)] as OwnableTile;
const decks = Object.keys(CARDS) as CardDeck[];

describe.each(THEMES.filter((t) => LOOKS[t.id]).map((t) => [t.name, LOOKS[t.id]!, t.id] as const))("%s", (_name, look, id) => {
  it("has a coin and a figure for every piece", () => {
    const pictures = TOKENS.flatMap(({ name }) => [...Object.values(look.coin(name)), look.figure(name)]);
    expect(pictures).toHaveLength(TOKENS.length * 4);
    expect(new Set(pictures).size).toBe(pictures.length);
    expect(pictures.every(Boolean)).toBe(true);
  });

  it("has an icon for every tile, a house and a hotel, a colour for every set, and a middle for the board", () => {
    for (const what of [...BOARD, "house", "hotel"] as const) expect(renderToStaticMarkup(look.icon(what))).toMatch(/<svg.*<(path|circle|g|image)/s);
    const groups = BOARD.flatMap((t) => (t.type === "property" ? [t.group] : []));
    expect(new Set(groups.map((group) => look.sets[group])).size).toBe(8);
    expect(look.centre).toBeTruthy();
  });

  it("calls every piece by a name of its own, and has a colour for stations and one for utilities", () => {
    const names = TOKENS.map(({ name }) => look.pieceName(name));
    expect(new Set(names).size).toBe(TOKENS.length);
    // The picker names it by itself: "Dog", "Vaultor".
    const picker = draw(id, <ColorPicker label="Colour" value="#ef4444" taken={[]} onPick={() => {}} />);
    for (const name of names) expect(picker).toContain(`title="${name.replace(/^the ./, (start) => start.at(-1)!.toUpperCase())}"`);
    expect(look.kinds.station).not.toBe(look.kinds.utility);
  });

  it("has a card for every tile", () => {
    for (const t of BOARD) expect(renderToStaticMarkup(look.cardArt(t))).toMatch(/<(img|svg)/);
  });

  it("stands the same landmark on a tile's card as on the tile", () => {
    for (const t of BOARD) {
      const icon = renderToStaticMarkup(look.icon(t)).match(/data-icon="([^"]+)"/)![1];
      expect(renderToStaticMarkup(look.cardArt(t)), plainTileName(t.index)).toContain(`data-icon="${icon}"`);
    }
  });
});

describe("Model city's pieces", () => {
  it("show the dog and the cat sitting, then walking the way they go, and the others as before", () => {
    // The first colour is the dog's, the second the cat's; the third has no legs.
    const seats = ["Ann", "Ben", "Cas"].map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!.value }));
    const players = createGame({ players: seats }).players.map((p) => ({ ...p, position: 5 }));
    const still = draw("city", <Board words={WORDS.city} players={players} />);
    expect(still.match(/piece--walker/g)).toHaveLength(2);
    expect(still).not.toMatch(/walker--|piece--travelling/);
    for (const [id, sheet] of [["Ann", "dog.webp"], ["Ben", "cat.webp"]] as const) {
      // Sent back along the bottom, it looks right. Only the one on its way walks, in its own pictures.
      const going = draw("city", <Board words={WORDS.city} players={players} travel={{ ...planTrip(5, -3)[1]!, playerId: id }} />);
      const walking = going.match(/<span class="piece piece--walker piece--travelling" data-motion="walk"[^>]*>/g);
      expect(walking).toHaveLength(1);
      expect(walking![0]).toContain(sheet);
    }
  });
});

describe("Model city's icons", () => {
  it("give every place its own landmark, and every station the same train", () => {
    const names = (type: string) => new Set(BOARD.filter((t) => t.type === type).map(iconName));
    expect(names("property").size).toBe(22);
    expect(names("station").size).toBe(1);
    for (const t of BOARD) expect(ICONS[iconName(t)], plainTileName(t.index)).toBeTruthy();
  });

  it("wear the same icon on a tile's card as on the tile", () => {
    for (const t of BOARD) expect(draw("city", LOOKS.city!.cardArt(t))).toContain(`data-icon="${iconName(t)}"`);
  });

  it("glow over the bay at dusk on every card, with one frame for each set", () => {
    for (const t of BOARD) expect(draw("city", LOOKS.city!.cardArt(t)), plainTileName(t.index)).toContain("card-art__landmark");
    expect(new Set(BOARD.filter((t) => t.type === "property").map(cardFrame)).size).toBe(8);
  });
});

describe("who fetches a player for jail", () => {
  const players = createGame({ players: ["Ann", "Ben"].map((name, i) => ({ id: name, name, color: PLAYER_COLORS[i]!.value })) }).players;
  const trip = vanTrip(30, "Ann");
  const onBoard = (theme: ThemeId, step: VanStep) => draw(theme, <Board words={WORDS[theme]} players={players} van={{ ...step, trip, at: 0 }} />);

  it("is the van on its tile, with the player on its roof, or in Crownmere the jailer over the board, and never both", () => {
    const [out, back] = [trip[0]!, trip.at(-1)!];
    for (const { id } of THEMES) {
      const jailer = id === "kingdom";
      expect(onBoard(id, out).includes('class="van"')).toBe(!jailer);
      expect(onBoard(id, out).includes('class="jailer"')).toBe(jailer);
      const player = jailer ? "jailer__piece" : "van__passenger";
      expect(onBoard(id, out)).not.toContain(player);
      expect(onBoard(id, back)).toContain(player);
      expect(onBoard(id, back).includes("jailer__chain")).toBe(jailer);
    }
  });

  it("has a message of his own, and his picture is fetched early", () => {
    expect(LOOKS.kingdom.fetches.coming).toContain("jailer");
    expect(LOOKS.city.fetches.coming).toContain("Police");
    expect(LOOKS.kingdom.laterPictures).toEqual([expect.stringContaining("jailer.webp")]);
  });
});

describe("Crownmere's pieces", () => {
  const look = LOOKS.kingdom;

  it("are its own miniatures everywhere, with no toy of another theme left", () => {
    for (const { name } of TOKENS) {
      for (const url of [...Object.values(look.coin(name)), look.figure(name), ...look.piecePictures(name)]) expect(url, name).toContain("/themes/kingdom/art/");
      // They are metal on a base: they hop, and don't walk as the dog and the cat do.
      expect(look.motions(name), name).toBeUndefined();
      // The coins a player picks from are fetched before the board opens.
      expect(look.pictures).toContain(look.coin(name).whole);
    }
    expect(look.pictures.filter((url) => url.includes("/themes/city/"))).toEqual([]);
  });

  it("are the owner's knight, queen, wizard and ranger, named with their colour while four of them stand in for others", () => {
    const people = TOKENS.map(({ name }) => look.pieceName(name).split(" ").at(-1));
    expect(people).toEqual(["knight", "knight", "ranger", "queen", "queen", "wizard", "wizard", "ranger"]);
  });
});

describe("Crownmere's dice", () => {
  it("have the bone fetched before the board opens, so the first roll is not of plain dice", () => {
    expect(LOOKS.kingdom.pictures.filter((url) => url.includes("bone"))).toHaveLength(1);
  });
});

describe("the waiting room's pictures", () => {
  it("show each theme's own board", () => {
    const files = THEMES.flatMap(({ id }) => Object.values(LOOKS[id].room));
    expect(new Set(files).size).toBe(files.length);
    for (const { id } of THEMES) for (const file of Object.values(LOOKS[id].room)) expect(file).toContain(`/themes/${id}/art/room/`);
  });
});

describe("Crownmere's paintings", () => {
  it("give every place the painting of its own name, and the decks, taxes and corners one of six signs", () => {
    for (const t of BOARD.filter(isOwnable)) expect(paintingOf(t)).toBe(WORDS.kingdom.tiles[t.index]!.toLowerCase().replace(/ /g, "-"));
    const signs = (type: string) => BOARD.filter((t) => t.type === type).map(paintingOf);
    expect(signs("chance")).toEqual(["raven", "raven", "raven"]);
    expect(signs("chest")).toEqual(["chest", "chest", "chest"]);
    expect(signs("tax")).toEqual(["scroll", "scroll"]);
    expect(["start", "jail", "holiday", "goToJail"].flatMap(signs)).toEqual(["crown", "gate", "helmet", "swords"]);
  });

  it("are files, on the tile and on its card, and all are fetched before the board opens", () => {
    for (const t of BOARD) {
      const file = paintingFile(paintingOf(t));
      expect(draw("kingdom", LOOKS.kingdom.icon(t)), plainTileName(t.index)).toContain(`href="${file}"`);
      expect(draw("kingdom", LOOKS.kingdom.cardArt(t)), plainTileName(t.index)).toContain(`href="${file}"`);
      expect(LOOKS.kingdom.pictures).toContain(file);
    }
  });
});

describe("a game in each theme", () => {
  const game = createGame({
    players: [
      { id: "a", name: "Ann", color: "#ef4444" },
      { id: "b", name: "Bob", color: "#3b82f6" },
    ],
  });
  const properties = { ...game.properties, 1: { owner: "a", buildings: 2, mortgaged: false }, 3: { owner: "a", buildings: HOTEL, mortgaged: false } };
  const board = (theme: ThemeId) => draw(theme, <Board words={WORDS.city} players={game.players} currentPlayerId="a" properties={properties} />);

  it("Model city stands each player's figure over the board, not on the tiles", () => {
    const html = board("city");
    expect(html).not.toContain("tile__tokens");
    expect(html.match(/class="piece /g)).toHaveLength(2);
    expect(html).toContain('aria-label="Ann, the dog"');
    expect(html).toContain('aria-label="Bob, the cat"');
    expect(html.match(/data-icon="house"/g)).toHaveLength(2);
    expect(html.match(/data-icon="hotel"/g)).toHaveLength(1);
    // Ann's two tiles show her colour only, not her piece.
    expect(html.match(/tile__owner/g)).toHaveLength(2);
    expect(html).not.toContain("coin");
  });

  it("Last Encore plays with instruments, amp stacks and a main stage", () => {
    const html = board("lastEncore");
    expect(html).toContain('aria-label="Ann, the guitar"');
    expect(html).toContain('aria-label="Bob, the drum kit"');
    expect(html.match(/data-icon="house"/g)).toHaveLength(2);
    expect(html.match(/data-icon="hotel"/g)).toHaveLength(1);
  });

  it("Crownmere has its map in the middle, cottages and a stronghold", () => {
    const html = board("kingdom");
    expect(html).toContain("kingdom/art/centre.webp");
    expect(html.match(/data-icon="house"/g)).toHaveLength(2);
    expect(html.match(/data-icon="hotel"/g)).toHaveLength(1);
    expect(html).not.toContain("themes/city/art/scenes");
  });

  it("Model city's colours are picked by their coin", () => {
    const picker = <ColorPicker label="Colour" value="#ef4444" taken={[]} onPick={() => {}} />;
    expect(draw("city", picker).match(/swatch__coin/g)).toHaveLength(8);
  });
});

describe("Model city's property card", () => {
  it("shows the same rents as the rent table, in the same order, in every kind of tile and rule", () => {
    for (const settings of [DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, doubleRentOnFullSet: false }]) {
      for (const t of BOARD.filter(isOwnable)) {
        const lines = rentLines(t, settings);
        expect(lines.map((l) => l.value.replace("the dice", "dice total"))).toEqual(rentRows(t, settings).map((r) => r.value));
        expect(new Set(lines.map((l) => l.label)).size).toBe(lines.length);
      }
    }
  });

  it("names each row", () => {
    const labels = (doubleRentOnFullSet: boolean) => rentLines(tile("Mudbrook"), { ...DEFAULT_SETTINGS, doubleRentOnFullSet }).map((l) => l.label);
    expect(labels(true)).toEqual(["No houses", "Whole set", "1 house", "2 houses", "3 houses", "4 houses", "Hotel"]);
    expect(labels(false)).toEqual(["No houses", "1 house", "2 houses", "3 houses", "4 houses", "Hotel"]);
  });

  it("says what a house or hotel costs on every place, and only there", () => {
    for (const t of BOARD.filter(isOwnable)) {
      const html = draw("city", <PlaceCard tile={t} settings={DEFAULT_SETTINGS} currentRow={null} mortgaged={false} />);
      if (t.type === "property") expect(html).toContain(`<dt>Each house or hotel</dt><dd>$${t.houseCost}</dd>`);
      else expect(html).not.toContain("Each house or hotel");
    }
  });

  it("marks the rent charged now, and turns over when mortgaged", () => {
    const now = draw("city", <PlaceCard tile={tile("Mudbrook")} settings={DEFAULT_SETTINGS} currentRow={3} mortgaged={false} />);
    expect(now).toMatch(/aria-current="true"><dt>2 houses<\/dt>/);
    const mortgaged = draw("city", <PlaceCard tile={tile("Mudbrook")} settings={DEFAULT_SETTINGS} currentRow={null} mortgaged />);
    expect(mortgaged).toContain("No rent for now");
    expect(mortgaged).toContain("$33");
    expect(mortgaged).not.toContain("2 houses");
  });
});

describe("ThemePicker", () => {
  const picker = (value: ThemeId) => renderToStaticMarkup(<ThemePicker value={value} onPick={() => {}} />);

  it("is shown even with one theme, with Model city picked", () => {
    const html = picker("city");
    expect(html.match(/name="theme"/g)).toHaveLength(OFFERED_THEMES.length);
    expect(html).toMatch(/<input[^>]*name="theme"[^>]*value="city"[^>]*checked=""|<input[^>]*name="theme"[^>]*checked=""[^>]*value="city"/);
    expect(html).toContain("Model city");
  });

  it("shows an unfinished theme only while we work on the game, never in the built one", () => {
    expect(themesToPick("development")).toEqual(THEMES);
    expect(themesToPick("production")).toEqual(OFFERED_THEMES);
  });

  it("offers no theme that isn't finished", () => {
    for (const { id, name } of THEMES) expect(picker("city").includes(name), id).toBe(OFFERED_THEMES.some((theme) => theme.id === id));
  });
});
