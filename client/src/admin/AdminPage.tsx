/**
 * `/admin`: the private page of the people who run the game (docs/ADMIN.md).
 * It asks for the admin key, then shows the menu and its pages (pages.ts).
 * Loaded only when it is opened (App.tsx), so players never download it. It
 * needs no game connection, and doesn't wait for the game's pictures.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { GAME_NAME } from "../name.js";
import { followLink } from "../route.js";
import { AdminGuard } from "./AdminGuard.js";
import { Tips } from "./Charts.js";
import { CountriesPage } from "./CountriesPage.js";
import { Icon } from "./Icon.js";
import { FairPage } from "./FairPage.js";
import { GamesPage } from "./GamesPage.js";
import { LivePage, countsOf } from "./LivePage.js";
import { ALL_GAMES } from "./narrowed.js";
import { ADMIN_KEY_KEPT, LIVE_REFRESH_MS, askLive, useLive, type Asker, type Live, type Refusal } from "./live.js";
import { PERIODS } from "./numbers.js";
import { OverviewPage } from "./OverviewPage.js";
import { PAGES, PAGE_NAMES, pageOf, pathOf, type PageName } from "./pages.js";
import { ServerPage } from "./ServerPage.js";
import { VisitorsPage } from "./VisitorsPage.js";
import "./admin.css";

const REFUSED: Record<Refusal, string> = {
  "wrong-key": "That key isn’t right.",
  "not-set-up": "The admin page isn’t set up: the server has no ADMIN_KEY, or it is too short (README.md, “Deploying”).",
  unreachable: "The server can’t be reached. Try again in a moment.",
  "no-stats": "The server’s stats database doesn’t answer.",
};

/** `view`: which page the address asks for (pages.ts). */
export default function AdminPage({ view }: { view: string }) {
  useTitle();
  const look = useLook();
  const [key, setKey] = useState(() => sessionStorage.getItem(ADMIN_KEY_KEPT));
  const [refused, setRefused] = useState<Refusal | null>(null);
  const open = (given: string) => {
    sessionStorage.setItem(ADMIN_KEY_KEPT, given);
    setRefused(null);
    setKey(given);
  };
  const close = useCallback((why: Refusal | null) => {
    sessionStorage.removeItem(ADMIN_KEY_KEPT);
    setRefused(why);
    setKey(null);
  }, []);
  if (key === null) return <Login refused={refused} onOpen={open} />;
  return (
    <AdminGuard>
      <Dashboard adminKey={key} page={pageOf(view)} look={look} onClose={close} />
    </AdminGuard>
  );
}

function useTitle() {
  useEffect(() => {
    const before = document.title;
    document.title = `Admin · ${before}`;
    return () => void (document.title = before);
  }, []);
}

const LOOK_KEY = "boardGame.adminLook";
interface LookChoice {
  dark: boolean;
  change: () => void;
}

const darkDevice = () => matchMedia("(prefers-color-scheme: dark)");
const whenDeviceChanges = (changed: () => void) => {
  const device = darkDevice();
  device.addEventListener("change", changed);
  return () => device.removeEventListener("change", changed);
};

/** Dark or light: as the device is, until one is chosen here. */
function useLook(): LookChoice {
  const [chosen, setChosen] = useState(() => localStorage.getItem(LOOK_KEY));
  const deviceIsDark = useSyncExternalStore(whenDeviceChanges, () => darkDevice().matches);
  const dark = chosen ? chosen === "dark" : deviceIsDark;
  useLayoutEffect(() => {
    document.documentElement.dataset.admin = chosen ?? "";
    return () => void delete document.documentElement.dataset.admin;
  }, [chosen]);
  const change = () => {
    const next = dark ? "light" : "dark";
    localStorage.setItem(LOOK_KEY, next);
    setChosen(next);
  };
  return { dark, change };
}

export function Login({ refused, onOpen }: { refused: Refusal | null; onOpen: (key: string) => void }) {
  const [key, setKey] = useState("");
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState(refused);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const given = key.trim();
    setAsking(true);
    const asked = await askLive(given);
    if (asked.ok) return onOpen(given);
    setAsking(false);
    setProblem(asked.why);
  };
  return (
    <main className="admin admin__login">
      <form className="admin__card" onSubmit={(event) => void submit(event)}>
        <img src="/favicon.svg" alt="" width="46" height="46" />
        <h1>
          {GAME_NAME} <span>admin</span>
        </h1>
        <p>Only for the people who run the game.</p>
        <label>
          Admin key
          <input type="password" autoComplete="off" autoFocus value={key} onChange={(event) => setKey(event.target.value)} />
        </label>
        {problem && (
          <p className="admin__problem" role="alert">
            {REFUSED[problem]}
          </p>
        )}
        <button className="admin__button" disabled={asking || key.trim() === ""}>
          {asking ? "Opening…" : "Open the dashboard"}
        </button>
        <p>The key is forgotten when you close this tab.</p>
      </form>
    </main>
  );
}

/** How often the open rooms are asked for on the other pages, where only the menu counts the games: each request wakes the game server. */
const SELDOM_MS = 60_000;
const OVERVIEW_MS = 15_000;

function Dashboard({ adminKey, page, look, onClose }: { adminKey: string; page: PageName; look: LookChoice; onClose: (why: Refusal | null) => void }) {
  const [days, setDays] = useState(30);
  const [narrowed, setNarrowed] = useState(ALL_GAMES);
  const kept = useRef(new Map<string, unknown>()).current;
  const asker = useMemo((): Asker => ({ key: adminKey, onRefused: onClose, kept }), [adminKey, onClose, kept]);
  const live = useLive(adminKey, page === "live" ? LIVE_REFRESH_MS : page === "overview" ? OVERVIEW_MS : SELDOM_MS, onClose);
  useEffect(() => void scrollTo(0, 0), [page]);
  return (
    <Shell page={page} live={live} look={look} days={days} onDays={setDays} onLogOut={() => onClose(null)}>
      {page === "overview" && <OverviewPage asker={asker} days={days} live={live.live} />}
      {page === "live" && live.live && <LivePage live={live.live} />}
      {page === "visitors" && <VisitorsPage asker={asker} days={days} />}
      {page === "countries" && <CountriesPage asker={asker} days={days} />}
      {page === "games" && <GamesPage asker={asker} days={days} narrowed={narrowed} onNarrow={setNarrowed} />}
      {page === "fair" && <FairPage asker={asker} days={days} narrowed={narrowed} onNarrow={setNarrowed} />}
      {page === "server" && <ServerPage asker={asker} days={days} live={live.live} />}
    </Shell>
  );
}

export interface ShellProps {
  page: PageName;
  live: Live;
  look: LookChoice;
  days: number;
  onDays: (days: number) => void;
  onLogOut: () => void;
  children: ReactNode;
}

/** The menu and the bar round a page. */
export function Shell({ page, live: { live, at, lost }, look, days, onDays, onLogOut, children }: ShellProps) {
  const [folded, setFolded] = useState(false);
  const { title, says, period } = PAGES[page];
  return (
    <div className={folded ? "admin admin__app admin__app--folded" : "admin admin__app"}>
      <Menu page={page} games={live ? countsOf(live).games : 0} />
      <div>
        <div className="admin__bar">
          <button className="admin__fold" aria-label="Small or wide menu" aria-pressed={folded} onClick={() => setFolded(!folded)}>
            <Icon name="menu" />
          </button>
          <p className={lost ? "admin__state admin__state--lost" : "admin__state"}>
            <i />
            <span>{!live ? (lost ? "Can’t reach the server, trying again" : "Asking the server…") : <Updated at={at} lost={lost} />}</span>
          </p>
          <button aria-label={look.dark ? "Light look" : "Dark look"} title={look.dark ? "Light look" : "Dark look"} onClick={look.change}>
            <Icon name={look.dark ? "sun" : "moon"} />
          </button>
          <button aria-label="Log out" title="Log out" onClick={onLogOut}>
            <Icon name="out" />
          </button>
        </div>
        <main>
          <header>
            <div>
              <h1>{title}</h1>
              <p>{says}</p>
            </div>
            {period && (
              <div className="admin__pick" role="group" aria-label="Period">
                {PERIODS.map((one) => (
                  <button key={one.days} aria-pressed={one.days === days} onClick={() => onDays(one.days)}>
                    {one.name}
                  </button>
                ))}
              </div>
            )}
          </header>
          {children}
        </main>
      </div>
      <Tips />
    </div>
  );
}

const GROUPS = [...new Set(PAGE_NAMES.map((name) => PAGES[name].group))];

/** At the side; on a phone at the bottom, with what has no room there under More. */
function Menu({ page, games }: { page: PageName; games: number }) {
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!more) return;
    const outside = ({ target }: Event) => {
      if (!menu.current?.contains(target as Node)) setMore(false);
    };
    const escape = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setMore(false);
    };
    addEventListener("pointerdown", outside);
    addEventListener("keydown", escape);
    return () => {
      removeEventListener("pointerdown", outside);
      removeEventListener("keydown", escape);
    };
  }, [more]);
  return (
    <nav ref={menu} className={more ? "admin__menu admin__menu--more" : "admin__menu"} aria-label="Dashboard">
      <div className="admin__brand">
        <img src="/favicon.svg" alt="" width="30" height="30" />
        <span>{GAME_NAME}</span>
        <small>Admin</small>
      </div>
      {GROUPS.map((group) => (
        <div key={group} className="admin__group">
          <h2>{group}</h2>
          {PAGE_NAMES.filter((name) => PAGES[name].group === group).map((name) => (
            <a
              key={name}
              className={PAGES[name].phone ? undefined : "admin__rest"}
              href={pathOf(name)}
              title={PAGES[name].title}
              aria-current={name === page ? "page" : undefined}
              onClick={(event) => {
                setMore(false);
                followLink(event, pathOf(name));
              }}
            >
              <Icon name={PAGES[name].icon} />
              <span>{PAGES[name].title}</span>
              {name === "live" && games > 0 && <b aria-label={`${games} being played`}>{games}</b>}
            </a>
          ))}
        </div>
      ))}
      <button className={PAGES[page].phone ? "admin__more" : "admin__more admin__more--on"} aria-expanded={more} onClick={() => setMore(!more)}>
        <Icon name="menu" />
        <span>More</span>
      </button>
    </nav>
  );
}

/** How old the numbers are, counting on by itself. */
function Updated({ at, lost }: { at: number; lost: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  const age = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
  return lost ? `Can’t reach the server: numbers from ${age} ago` : `Updated ${age} ago`;
}
