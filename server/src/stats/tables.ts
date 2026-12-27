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
];
