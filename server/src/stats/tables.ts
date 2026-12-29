/**
 * The tables of the stats database (docs/ADMIN.md, section 6), made by the
 * server itself: each entry is run once, in order, and all of it or nothing
 * (`Stats`). Never change an entry that is live: add one. An older server must
 * be able to work with newer tables, as a deploy can be taken back.
 */
export const TABLES: ReadonlyArray<readonly string[]> = [
  [
    // How often something happened on a day (UTC): `what`, of which kind. Nothing here is about one person.
    `CREATE TABLE day_counts (
      day TEXT NOT NULL,
      what TEXT NOT NULL,
      which TEXT NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (day, what, which)
    ) WITHOUT ROWID`,
  ],
  [
    // One row for each visitor of the running day (UTC), then added up in day_counts and deleted (visits.ts).
    `CREATE TABLE visits_today (
      day TEXT NOT NULL,
      visitor TEXT NOT NULL,
      country TEXT NOT NULL,
      device TEXT NOT NULL,
      page TEXT NOT NULL,
      via TEXT NOT NULL,
      hour TEXT NOT NULL,
      step INTEGER NOT NULL,
      PRIMARY KEY (day, visitor)
    ) WITHOUT ROWID`,
    // What makes a visitor's mark one of its day only. Deleted with the marks.
    `CREATE TABLE salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID`,
  ],
  [
    // One row for each online game (games.ts), with no names. Times in ms, waited in seconds; what ends in JSON is a list.
    `CREATE TABLE games (
      id TEXT PRIMARY KEY,
      started_at INTEGER NOT NULL,
      waited INTEGER,
      public INTEGER NOT NULL,
      players INTEGER NOT NULL,
      bots INTEGER NOT NULL,
      countries TEXT NOT NULL,
      characters TEXT NOT NULL,
      settings TEXT NOT NULL,
      version TEXT NOT NULL,
      ended_at INTEGER,
      ending TEXT,
      winner_bot INTEGER,
      winner_seat INTEGER,
      winner_set TEXT,
      written INTEGER,
      voice INTEGER,
      live INTEGER,
      back INTEGER,
      rounds INTEGER,
      turns INTEGER,
      houses INTEGER,
      auctions INTEGER,
      jail INTEGER,
      offers INTEGER,
      trades INTEGER,
      first_set INTEGER,
      first_out INTEGER,
      removals TEXT,
      money TEXT,
      dice TEXT,
      tiles TEXT
    )`,
    `CREATE INDEX games_by_start ON games (started_at)`,
  ],
  [
    // The owner's links for posts in groups (links.ts). A removed one stays, so that its code isn't given again.
    `CREATE TABLE links (
      code TEXT PRIMARY KEY,
      place TEXT NOT NULL,
      name TEXT NOT NULL,
      post INTEGER NOT NULL,
      made_at INTEGER NOT NULL,
      removed INTEGER NOT NULL DEFAULT 0
    ) WITHOUT ROWID`,
    // The code of the first of them that this visitor came by that day.
    `ALTER TABLE visits_today ADD COLUMN link TEXT NOT NULL DEFAULT ''`,
  ],
  [
    // One row for each player who said that we may count them when they come back (players.ts); `id`: the hash of their browser's random number.
    `CREATE TABLE players (
      id TEXT PRIMARY KEY,
      first_day TEXT NOT NULL,
      last_day TEXT NOT NULL,
      link TEXT NOT NULL,
      day1 INTEGER NOT NULL DEFAULT 0,
      day7 INTEGER NOT NULL DEFAULT 0,
      day30 INTEGER NOT NULL DEFAULT 0
    ) WITHOUT ROWID`,
  ],
];
