/** The admin page's Links: the order, the sums by group, and what it sends. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { POST_PLACES, type LinksAnswer, type PostPlace } from "../../../server/src/adminApi.js";
import { STEPS } from "../../../server/src/stats/visits.js";
import { change } from "./live.js";
import { Links, NewLink, linkOf, rowsOf } from "./LinksPage.js";
import { STEP_NAMES } from "./numbers.js";

const DAY = Date.parse("2026-12-20T12:00:00Z");
const link = (code: string, place: PostPlace, name: string, post: number, steps: number[], madeAt = DAY): LinksAnswer["links"][number] => ({ code, place, name, post, steps, madeAt });
const LINKS = [
  link("fb-a-02", "facebook", "Group A", 2, [10, 2, 1, 2, 0], DAY + 2 * 86_400_000),
  link("rd-a-01", "reddit", "Group A", 1, [90, 5, 1, 1, 0]),
  link("fb-b-01", "facebook", "Group B", 1, [0, 0, 0, 0, 0]),
  link("fb-a-01", "facebook", "Group A", 1, [4, 0, 1, 0, 1]),
];
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const page = (links: LinksAnswer["links"]) => text(renderToStaticMarkup(<Links links={links} onRemove={async () => null}>{null}</Links>));

describe("the rows", () => {
  it("count everyone who came as far as each step, and put the most players first, not the most visits", () => {
    expect(rowsOf(LINKS, "post").map(({ name, visits, joined, played, finished }) => [name, visits, joined, played, finished])).toEqual([
      ["Group A, post 2", 15, 5, 3, 2],
      ["Group A, post 1", 97, 7, 2, 1],
      ["Group A, post 1", 6, 2, 2, 1],
      ["Group B, post 1", 0, 0, 0, 0],
    ]);
  });

  it("add up the posts of a group, but not of groups with the same name elsewhere", () => {
    expect(rowsOf(LINKS, "group").map(({ place, name, posts, visits, played, madeAt }) => [place, name, posts, visits, played, madeAt - DAY])).toEqual([
      ["Facebook", "Group A", 2, 21, 5, 2 * 86_400_000],
      ["Reddit", "Group A", 1, 97, 2, 0],
      ["Facebook", "Group B", 1, 0, 0, 0],
    ]);
  });

  it("rest on the steps the server counts", () => {
    expect(STEPS.length).toBe(STEP_NAMES.length);
    expect(STEPS.slice(0, 4)).toEqual(["opened", "joined", "played", "finished"]);
  });
});

describe("the page", () => {
  it("shows the numbers of each group", () => {
    const shown = page(LINKS);
    expect(shown).toContain("Where Players Visits Of visits In a room To the end Posts Players a post Group A Facebook, last 22 Dec 5 21 24% 7 3 2 2.5 Group A Reddit, 20 Dec 2 97 2% 7 1 1 2 Group B Facebook, 20 Dec 0 0 – 0 0 1 0");
    expect(shown).toContain("5 of 21 visits");
    expect(shown).toContain("118 visits and 7 players from your posts in this time.");
  });

  it("says so when there is no link, or nobody came", () => {
    expect(page([])).toContain("No links yet.");
    const nobody = page([LINKS[2]!]);
    expect(nobody).toContain("Nobody came by one of your links in this time.");
    expect(nobody).not.toMatch(/NaN|Infinity/);
  });

  it("offers every place the server takes", () => {
    const form = text(renderToStaticMarkup(<NewLink onMake={async () => ({ problem: "" })} />));
    for (const { name } of Object.values(POST_PLACES)) expect(form).toContain(name);
  });

  it("gives a link to the home page", () => {
    expect(linkOf("https://spinit.komnlabs.com", "fb-a-01")).toBe("https://spinit.komnlabs.com/?ref=fb-a-01");
  });
});

describe("a change", () => {
  const answered = (status: number, body: unknown) => vi.fn<typeof fetch>(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  const asker = () => ({ key: "the-key", onRefused: vi.fn() });

  it("is sent with the key, and its answer is given back", async () => {
    const get = answered(200, { code: "fb-a-01" });
    expect(await change(asker(), "POST", "/admin/api/links", { place: "facebook", name: "A" }, get)).toEqual({ answer: { code: "fb-a-01" } });
    expect(get).toHaveBeenCalledWith("/admin/api/links", expect.objectContaining({ method: "POST", headers: { Authorization: "Bearer the-key" }, body: '{"place":"facebook","name":"A"}' }));
  });

  it("that is refused says why, in the server's words or in ours", async () => {
    expect(await change(asker(), "POST", "/x", {}, answered(409, { problem: "There are 500 links" }))).toEqual({ problem: "There are 500 links" });
    const unreachable = { problem: expect.stringContaining("can’t be reached") };
    expect(await change(asker(), "DELETE", "/x", undefined, answered(502, "<html>"))).toEqual(unreachable);
    expect(await change(asker(), "DELETE", "/x", undefined, vi.fn(async () => Promise.reject(new Error("offline"))))).toEqual(unreachable);
  });

  it("closes the page when the key isn't taken any more", async () => {
    const one = asker();
    await change(one, "DELETE", "/x", undefined, answered(401, "Wrong key"));
    expect(one.onRefused).toHaveBeenCalledWith("wrong-key");
  });
});
