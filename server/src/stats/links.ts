/**
 * The owner's links for posts (docs/ADMIN.md, section 6): one for each post in
 * a group, `/?ref=fb-a-01`, so that the admin page can say which posts bring
 * players. Making and removing one is all the admin page can change, and it
 * touches no room and no game. The Worker does it, as it reads the past days.
 */
import { MAX_LINKS, MAX_LINK_NAME, POST_PLACES, type LinksAnswer, type PostLink, type PostPlace } from "../adminApi.js";
import { sumsOf, type Period } from "./history.js";
import type { StatsDatabase } from "./stats.js";
import { LINK_COUNT, STEPS } from "./visits.js";

/** Most of a group's name that its code has. */
const LONGEST_SLUG = 12;

export async function linksHistory(database: StatsDatabase, period: Period): Promise<LinksAnswer> {
  const [links, { sums, add }, running] = await Promise.all([
    database.read("SELECT code, place, name, post, made_at FROM links WHERE removed = 0 ORDER BY made_at DESC, code"),
    sumsOf(database, ["link"], period),
    database.read(`SELECT 1 AS recent, 'link' AS what, ${LINK_COUNT} AS which, count(*) AS count FROM visits_today WHERE link <> '' AND day BETWEEN ? AND ? GROUP BY 3`, period.from, period.today),
  ]);
  add(running);
  return {
    today: period.today,
    links: links.map(({ code, place, name, post, made_at }) => ({
      code: String(code),
      place: place as PostPlace,
      name: String(name),
      post: Number(post),
      madeAt: Number(made_at),
      steps: STEPS.map((_, step) => sums.now.link[`${String(code)}/${step}`] ?? 0),
    })),
  };
}

export interface Changed {
  status: number;
  body: object;
}
const no = (status: number, problem: string): Changed => ({ status, body: { problem } });

/** `POST` with `{ place, name }` makes a link for the next post there; `DELETE` with `?code=` removes one. */
export async function changeLinks(database: StatsDatabase | undefined, method: string, code: string | null, text: () => Promise<string>, now: number): Promise<Changed> {
  if (!database) return no(503, "This server has no stats database");
  try {
    return method === "POST" ? await make(database, given(await text()), now) : await remove(database, code);
  } catch (error) {
    console.warn("The stats database didn't change a link:", error);
    return no(503, "The stats database didn't answer");
  }
}

/** What was sent, if a link can be made of it. */
function given(text: string): { place: PostPlace; name: string } | null {
  try {
    const { place, name } = JSON.parse(text) as Record<string, unknown>;
    if (typeof place !== "string" || !Object.hasOwn(POST_PLACES, place) || typeof name !== "string") return null;
    const plain = name.replace(/[\s\p{C}]+/gu, " ").trim();
    return plain === "" || plain.length > MAX_LINK_NAME ? null : { place: place as PostPlace, name: plain };
  } catch {
    return null;
  }
}

async function make(database: StatsDatabase, wanted: { place: PostPlace; name: string } | null, now: number): Promise<Changed> {
  if (!wanted) return no(400, `Say where, and the group's name in at most ${MAX_LINK_NAME} letters`);
  // The removed ones too: their codes are still in old posts, so no other post gets them.
  const all = await database.read("SELECT code, place, name, post, removed FROM links");
  if (all.filter(({ removed }) => !removed).length >= MAX_LINKS) return no(409, `There are ${MAX_LINKS} links, which is the most. Remove some first.`);
  const same = (name: string) => name.toLocaleLowerCase("en");
  const group = all.filter(({ place, name }) => place === wanted.place && same(String(name)) === same(wanted.name));
  const post = Math.max(0, ...group.map((link) => Number(link.post))) + 1;
  const codes = new Set(all.map((link) => String(link.code)));
  const link: PostLink = { code: newCode(wanted, post, codes), place: wanted.place, name: group[0] ? String(group[0].name) : wanted.name, post, madeAt: now };
  await database.write([["INSERT INTO links (code, place, name, post, made_at) VALUES (?, ?, ?, ?, ?)", link.code, link.place, link.name, link.post, link.madeAt]]);
  return { status: 200, body: link };
}

/** `fb-a-01` for the first post in "Group A": where, the group in plain letters, which post. Another group that would get the same gets `fb-a2-01`. */
function newCode({ place, name }: { place: PostPlace; name: string }, post: number, taken: ReadonlySet<string>): string {
  const plain = name.normalize("NFKD").toLowerCase().replace(/^group\s+(?=.)/, "").replace(/[^a-z0-9]+/g, "").slice(0, LONGEST_SLUG) || "g";
  for (let other = 1; ; other++) {
    const code = `${POST_PLACES[place].code}-${plain}${other > 1 ? other : ""}-${String(post).padStart(2, "0")}`;
    if (!taken.has(code)) return code;
  }
}

/** Its row stays, so that its code is never given again. Removing one that isn't there is no error: a second tab may have done it. */
async function remove(database: StatsDatabase, code: string | null): Promise<Changed> {
  if (!code) return no(400, "Say which link");
  await database.write([["UPDATE links SET removed = 1 WHERE code = ?", code]]);
  return { status: 200, body: {} };
}
