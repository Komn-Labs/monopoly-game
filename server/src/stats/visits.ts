/**
 * Visitors to the pages that play online, for the admin page (docs/ADMIN.md,
 * section 6): how many on a day, from which country, on what, and how far they
 * came. Nothing is kept in the browser, and nobody can be followed to the next
 * day: a visitor is a hash of their internet address, their browser's name and
 * a salt made anew each day (UTC). When a day is over its visitors are added
 * up, each thing on its own, and their hashes and the salt are deleted.
 *
 * So the numbers are good for trends, not exact: two people with the same
 * browser in one home are one visitor, and one who comes on two days is two.
 */
import { createHash } from "node:crypto";
import { countedFor } from "../addresses.js";
import type { From } from "../hub.js";
import type { Statement } from "./stats.js";

export const DEVICES = ["phone", "tablet", "computer"] as const;
export const FIRST_PAGES = ["home", "invite"] as const;
export const UNKNOWN = "unknown";

/** How far a visitor came that day; each one means the ones before it too. */
export const STEPS = ["opened", "joined", "played", "finished", "another"] as const;
const [OPENED, JOINED, PLAYED, FINISHED, ANOTHER] = [0, 1, 2, 3, 4] as const;

/** The most visitors a day that are counted: each is written, may be written again, and is deleted, and other numbers need room too (`MAX_STATS_ROWS_A_DAY`). */
export const MAX_VISITORS = 5_000;
/** The most of them from one internet address: a program can say it is any browser. */
export const MAX_VISITORS_AN_ADDRESS = 100;
/** Written in one batch. */
export const MAX_IN_BATCH = 500;
/** A day is added up this long after its end, so that a game that began in it can still end in it. */
export const ADDED_UP_AFTER_MS = 3 * 3_600_000;

/** The apps' pages come from addresses of their own (`APP_ORIGINS` in worker.ts). */
export const viaOf = (origin: string | null | undefined): string => (origin === "https://localhost" ? "android" : origin === "capacitor://localhost" ? "iphone" : "website");

/** What a link's code looks like (links.ts). Whether the owner made it, only the database knows. */
const LINK_CODE = /^[a-z0-9-]{1,32}$/;

const oneOf = (known: readonly string[], given: string | null | undefined): string => (given && known.includes(given) ? given : UNKNOWN);

interface Visitor {
  readonly day: string;
  readonly mark: string;
  readonly facts: readonly [country: string, device: string, page: string, via: string, hour: string];
  step: number;
  /** A game began, but whether it is their first today only the database knows, as the server may have restarted. */
  again: boolean;
  /** The code in the address they came by, or empty, and whether the database was asked if it is one of the owner's. */
  link: string;
  linkAsked: boolean;
}

/** One connection's part in its visitor's day. */
export class Visit {
  private visitor: Visitor | undefined;
  /** What happened before the salt was there. */
  private early: Array<(visitor: Visitor) => void> | undefined = [];

  constructor(private readonly changed: (visitor: Visitor) => void) {}

  /** The visitor is known, or (undefined) isn't counted. */
  is(visitor: Visitor | undefined): void {
    this.visitor = visitor;
    for (const happen of this.early ?? []) if (visitor) happen(visitor);
    this.early = undefined;
  }

  /** Which row of `visits_today` is theirs, if they are counted. */
  get row(): { day: string; mark: string } | undefined {
    return this.visitor;
  }

  /** Took a seat in a room. */
  joined(): void {
    this.happened((visitor) => this.reached(visitor, JOINED));
  }

  /** Is in a game: also one they came back to. */
  played(): void {
    this.happened((visitor) => this.reached(visitor, PLAYED));
  }

  /** A game began with them in it. */
  began(): void {
    this.happened((visitor) => {
      visitor.step = visitor.step >= FINISHED ? ANOTHER : PLAYED;
      visitor.again = true;
      this.changed(visitor);
    });
  }

  /** Played a game to its end, or to their own bankruptcy. */
  finished(): void {
    this.happened((visitor) => this.reached(visitor, FINISHED));
  }

  private happened(happen: (visitor: Visitor) => void): void {
    if (this.visitor) happen(this.visitor);
    else this.early?.push(happen);
  }

  private reached(visitor: Visitor, step: number): void {
    if (visitor.step >= step) return;
    visitor.step = step;
    this.changed(visitor);
  }
}

/** Only a code the owner made is kept, and the first one of the day stays. */
const WRITE = `INSERT INTO visits_today (day, visitor, country, device, page, via, hour, step, link)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, coalesce((SELECT code FROM links WHERE code = ? AND removed = 0), ''))
  ON CONFLICT DO UPDATE SET step = CASE WHEN ? AND step >= ${FINISHED} THEN ${ANOTHER} ELSE max(step, excluded.step) END,
    link = CASE WHEN link = '' THEN excluded.link ELSE link END
  WHERE excluded.step > step OR (? AND step = ${FINISHED}) OR (link = '' AND excluded.link <> '')`;

/** Adds up the days before `day` and forgets who was who. All of it or nothing, so doing it twice adds nothing. */
export function addUpBefore(day: string): Statement[] {
  const add = (what: string, which: string, only = ""): Statement => [
    `INSERT INTO day_counts SELECT day, '${what}', ${which}, count(*) FROM visits_today WHERE day < ? ${only} GROUP BY 1, 3 ON CONFLICT DO UPDATE SET count = count + excluded.count`,
    day,
  ];
  return [
    ...Object.entries(VISIT_COUNTS).map(([what, which]) => add(what, which)),
    add("link", LINK_COUNT, "AND link <> ''"),
    ["DELETE FROM visits_today WHERE day < ?", day],
    ["DELETE FROM salts WHERE day < ?", day],
  ];
}

/** What a day's visitors are counted by, and how `day_counts` names each kind. Only the device is kept together with the step (`phone/2`), as the page compares them. */
export const VISIT_COUNTS = { country: "country", page: "CASE WHEN link = '' THEN page ELSE 'post' END", via: "via", hour: "hour", way: "device || '/' || step" } as const;
/** The same for those who came by one of the owner's links, `fb-a-01/2`: to see whether a post brings players or only visits. */
export const LINK_COUNT = "link || '/' || step";

export class Visitors {
  private day = "";
  private readonly known = new Map<string, Visitor>();
  /** How many came from each internet address (scrambled, addresses.ts) today. */
  private readonly from = new Map<string, number>();
  private readonly changed = new Set<Visitor>();

  /** `write`: there is something to write. */
  constructor(private readonly write: () => void) {}

  get waiting(): boolean {
    return this.changed.size > 0;
  }

  readonly mark = (visitor: Visitor): void => {
    this.changed.add(visitor);
    this.write();
  };

  /** Who this is today; undefined: too many came. `source`: where from, scrambled. */
  visitor(now: number, day: string, salt: string, source: string, country: string, from: From): Visitor | undefined {
    if (day !== this.day) {
      this.day = day;
      this.known.clear();
      this.from.clear();
    }
    const mark = createHash("sha256").update(JSON.stringify([salt, from.address ?? "", from.agent ?? ""])).digest("base64url");
    const link = LINK_CODE.test(from.link ?? "") ? from.link! : "";
    const known = this.known.get(mark);
    if (known) {
      // The first one counts; but one the database was asked about may not have been the owner's, so it is asked about another too.
      if (link !== "" && link !== known.link && (known.link === "" || known.linkAsked)) {
        known.link = link;
        known.linkAsked = false;
        this.mark(known);
      }
      return known;
    }
    const counted = countedFor(source);
    const full = counted.some(({ name, times }) => (this.from.get(name) ?? 0) >= MAX_VISITORS_AN_ADDRESS * times);
    if (full || this.known.size >= MAX_VISITORS) return undefined;
    for (const { name } of counted) this.from.set(name, (this.from.get(name) ?? 0) + 1);
    const hour = new Date(now).toISOString().slice(11, 13);
    const visitor: Visitor = {
      day,
      mark,
      facts: [country, oneOf(DEVICES, from.device), oneOf(FIRST_PAGES, from.page), viaOf(from.origin), hour],
      step: OPENED,
      again: false,
      link,
      linkAsked: false,
    };
    this.known.set(mark, visitor);
    this.mark(visitor);
    return visitor;
  }

  /** What changed, to be written; nothing of a day before `oldest`, which is added up already. `failed` puts it back: writing it twice does no harm. */
  take(oldest: string): { statements: Statement[]; failed: () => void } {
    const taken: Visitor[] = [];
    for (const visitor of this.changed) {
      if (taken.length === MAX_IN_BATCH) break;
      this.changed.delete(visitor);
      if (visitor.day >= oldest) taken.push(visitor);
    }
    const statements = taken.map(({ day, mark, facts, step, again, link }): Statement => [WRITE, day, mark, ...facts, step, link, Number(again), Number(again)]);
    // Said once: again, it would make a second game of the first.
    for (const visitor of taken) {
      visitor.again = false;
      visitor.linkAsked = true;
    }
    return { statements, failed: () => taken.forEach((visitor) => this.changed.add(visitor)) };
  }
}
