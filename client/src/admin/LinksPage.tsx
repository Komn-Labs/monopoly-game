/** The admin page's Links: one link for each post in a group, and which of them bring players. Making and removing links is all this dashboard can change. */
import { useState, type FormEvent, type ReactNode } from "react";
import { MAX_LINK_NAME, POST_PLACES, type LinksAnswer, type PostLink, type PostPlace } from "../../../server/src/adminApi.js";
import { browserCopyTools, copyText } from "../game/copyText.js";
import { change, useHistory, type Asker } from "./live.js";
import { dayName, many, percent, words } from "./numbers.js";
import { Bars, Card, Table } from "./parts.js";
import { Shown } from "./Period.js";

const LINKS = "/admin/api/links";

/** What is posted: "https://spinit.komnlabs.com/?ref=fb-a-01". */
export const linkOf = (origin: string, code: string): string => `${origin}/?ref=${code}`;

/** One post, or all posts of a group together. */
export interface Row {
  key: string;
  place: string;
  name: string;
  posts: number;
  /** The newest of them. */
  madeAt: number;
  visits: number;
  joined: number;
  played: number;
  finished: number;
  /** Of one post only. */
  link: PostLink | null;
}

/** Who brought the most players first. */
export function rowsOf(links: LinksAnswer["links"], by: "group" | "post"): Row[] {
  const rows = new Map<string, Row>();
  for (const { steps, ...link } of links) {
    const upTo = (step: number) => steps.slice(step).reduce((sum, count) => sum + count, 0);
    const [visits, joined, played, finished] = [upTo(0), upTo(1), upTo(2), upTo(3)];
    const key = by === "post" ? link.code : JSON.stringify([link.place, link.name]);
    const row = rows.get(key);
    if (!row) {
      const name = by === "post" ? `${link.name}, post ${link.post}` : link.name;
      rows.set(key, { key, place: POST_PLACES[link.place].name, name, posts: 1, madeAt: link.madeAt, visits, joined, played, finished, link: by === "post" ? link : null });
      continue;
    }
    row.posts++;
    row.madeAt = Math.max(row.madeAt, link.madeAt);
    row.visits += visits;
    row.joined += joined;
    row.played += played;
    row.finished += finished;
  }
  return [...rows.values()].sort((a, b) => b.played - a.played || b.visits - a.visits || b.madeAt - a.madeAt);
}

/** A number of players for each post, to one decimal. */
const each = (players: number, posts: number) => (players / posts).toLocaleString("en-US", { maximumFractionDigits: 1 });
const madeOn = (at: number) => dayName(new Date(at).toISOString().slice(0, 10));

export function LinksPage({ asker, days }: { asker: Asker; days: number }) {
  const [asked, setAsked] = useState(0);
  const askAgain = () => setAsked((times) => times + 1);
  const history = useHistory<LinksAnswer>(asker, LINKS, days, "", asked);
  return (
    <Shown history={history}>
      {({ links }) => (
        <Links
          links={links}
          onRemove={async (code) => {
            const done = await change(asker, "DELETE", `${LINKS}?code=${encodeURIComponent(code)}`);
            askAgain();
            return "problem" in done ? done.problem : null;
          }}
        >
          <NewLink
            onMake={async (place, name) => {
              const made = await change<PostLink>(asker, "POST", LINKS, { place, name });
              askAgain();
              return made;
            }}
          />
        </Links>
      )}
    </Shown>
  );
}

/** `children`: where a link is made. */
export function Links({ links, onRemove, children }: { links: LinksAnswer["links"]; onRemove: (code: string) => Promise<string | null>; children: ReactNode }) {
  const [by, setBy] = useState<"group" | "post">("group");
  const rows = rowsOf(links, by);
  const visits = rows.reduce((sum, row) => sum + row.visits, 0);
  const players = rows.reduce((sum, row) => sum + row.played, 0);
  const seen = rows.filter((row) => row.visits > 0).slice(0, 6);
  return (
    <div className="admin__view">
      <Card title="Your posts" says={by === "group" ? "By group. Whoever brought the most players comes first." : "Each post by itself. Whoever brought the most players comes first."}>
        <div className="admin__pick admin__pick--in" role="group" aria-label="Show by">
          {(["group", "post"] as const).map((one) => (
            <button key={one} aria-pressed={by === one} onClick={() => setBy(one)}>
              {one === "group" ? "By group" : "By post"}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p>No links yet. Make one below, and put it in your post.</p>
        ) : (
          <Table
            heads={["Where", "Players", "Visits", "Of visits", "In a room", "To the end", ...(by === "group" ? ["Posts", "Players a post"] : ["Link"])]}
            rows={rows.map((row) => ({
              key: row.key,
              cells: [
                <span className="admin__where">
                  {row.name}
                  <small>{`${row.place}, ${by === "group" && row.posts > 1 ? "last " : ""}${madeOn(row.madeAt)}`}</small>
                </span>,
                <b>{words(row.played)}</b>,
                words(row.visits),
                row.visits > 0 ? `${percent(row.played, row.visits)}%` : "–",
                words(row.joined),
                words(row.finished),
                ...(row.link ? [<OneLink code={row.link.code} onRemove={onRemove} />] : [words(row.posts), each(row.played, row.posts)]),
              ],
            }))}
          />
        )}
      </Card>
      {children}
      <Card size={7} title="Which brings the most players?" says="Many visits is not the same as many players">
        {seen.length === 0 ? (
          <p>Nobody came by one of your links in this time.</p>
        ) : (
          <Bars bars={seen.map((row) => ({ name: row.name, value: row.played, says: `${words(row.played)} of ${many(row.visits, "visit")}`, under: row.place }))} />
        )}
      </Card>
      <p className="admin__foot admin__wide12">
        {`${many(visits, "visit")} and ${many(players, "player")} from your posts in this time. Someone counts for the first of your links they came by that day, and as a player if they played that day. A link passed on to a friend keeps its code. Days begin at 00:00 UTC.`}
      </p>
    </div>
  );
}

/** A link of the list: copied, or removed after asking once more. */
function OneLink({ code, onRemove }: { code: string; onRemove: (code: string) => Promise<string | null> }) {
  const [state, setState] = useState<"" | "sure?" | "removing">("");
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    setState("removing");
    setProblem(await onRemove(code));
    setState("");
  };
  return (
    <span className="admin__one-link">
      {state === "" ? (
        <>
          <code>{code}</code>
          <Copy code={code} />
          <button className="admin__link" aria-label={`Remove ${code}`} onClick={() => setState("sure?")}>
            Remove
          </button>
        </>
      ) : (
        <>
          <span role="alert">{`Stop counting ${code}?`}</span>
          <button className="admin__link admin__link--bad" disabled={state === "removing"} onClick={() => void remove()}>
            {state === "removing" ? "Removing…" : "Yes, remove"}
          </button>
          <button className="admin__link" disabled={state === "removing"} onClick={() => setState("")}>
            Keep
          </button>
        </>
      )}
      {problem && <small className="admin__problem" role="alert">{problem}</small>}
    </span>
  );
}

function Copy({ code }: { code: string }) {
  const [says, setSays] = useState("Copy");
  // The browser wouldn't copy it: shown, to be copied by hand.
  const [byHand, setByHand] = useState(false);
  const link = linkOf(location.origin, code);
  const copy = async () => {
    if (await copyText(link, browserCopyTools())) setSays("Copied");
    else setByHand(true);
  };
  if (byHand) return <code>{link}</code>;
  return (
    <button className="admin__link" aria-label={`${says} the link ${code}`} onClick={() => void copy()} onBlur={() => setSays("Copy")}>
      {says}
    </button>
  );
}

export function NewLink({ onMake }: { onMake: (place: PostPlace, name: string) => Promise<{ answer: PostLink } | { problem: string }> }) {
  const [place, setPlace] = useState<PostPlace>("facebook");
  const [name, setName] = useState("");
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<{ answer: PostLink } | { problem: string } | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMaking(true);
    setMade(await onMake(place, name.trim()));
    setMaking(false);
  };
  return (
    <Card size={5} title="Make a link for a post" says="One link for each post, so you can tell them apart">
      <form className="admin__form" onSubmit={(event) => void submit(event)}>
        <label>
          Where
          <select value={place} onChange={(event) => setPlace(event.target.value as PostPlace)}>
            {(Object.keys(POST_PLACES) as PostPlace[]).map((one) => (
              <option key={one} value={one}>
                {POST_PLACES[one].name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Group or page
          <input value={name} maxLength={MAX_LINK_NAME} autoComplete="off" placeholder="Group D" onChange={(event) => setName(event.target.value)} />
        </label>
        <button className="admin__button" disabled={making || name.trim() === ""}>
          {making ? "Making…" : "Make the link"}
        </button>
      </form>
      <div role="status">
        {made && "problem" in made && <p className="admin__problem">{made.problem}</p>}
        {made && "answer" in made && (
          <div className="admin__made">
            <p>{`Post ${made.answer.post} in ${made.answer.name}. Put this link in it:`}</p>
            <code>{linkOf(location.origin, made.answer.code)}</code>
            <Copy key={made.answer.code} code={made.answer.code} />
          </div>
        )}
      </div>
      <p className="admin__form-note">The code is in the link, so whoever reads the post can see it.</p>
    </Card>
  );
}
