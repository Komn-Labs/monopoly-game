/**
 * `/admin`: the private page of the people who run the game (docs/ADMIN.md).
 * It asks for the admin key, then shows the menu and its pages: Live for now.
 * Loaded only when it is opened (App.tsx), so players never download it. It
 * needs no game connection, and doesn't wait for the game's pictures.
 */
import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { GAME_NAME } from "../name.js";
import { ADMIN, followLink } from "../route.js";
import { AdminGuard } from "./AdminGuard.js";
import { Icon } from "./Icon.js";
import { LivePage, countsOf } from "./LivePage.js";
import { ADMIN_KEY_KEPT, askLive, useLive, type Live, type Refusal } from "./live.js";
import "./admin.css";

const REFUSED: Record<Refusal, string> = {
  "wrong-key": "That key isn’t right.",
  "not-set-up": "The admin page isn’t set up: the server has no ADMIN_KEY, or it is too short (README.md, “Deploying”).",
  unreachable: "The server can’t be reached. Try again in a moment.",
};

export default function AdminPage() {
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
      <Dashboard adminKey={key} look={look} onClose={close} />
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

function Dashboard({ adminKey, look, onClose }: { adminKey: string; look: LookChoice; onClose: (why: Refusal | null) => void }) {
  const live = useLive(adminKey, onClose);
  return <Shell live={live} look={look} onLogOut={() => onClose(null)} />;
}

/** The menu and the bar round a page. The menu lists the pages that are built. */
export function Shell({ live: { live, at, lost }, look, onLogOut }: { live: Live; look: LookChoice; onLogOut: () => void }) {
  const [folded, setFolded] = useState(false);
  const games = live ? countsOf(live).games : 0;
  return (
    <div className={folded ? "admin admin__app admin__app--folded" : "admin admin__app"}>
      <nav className="admin__menu" aria-label="Dashboard">
        <div className="admin__brand">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          <span>{GAME_NAME}</span>
          <small>Admin</small>
        </div>
        <h2>Now</h2>
        <a href={ADMIN} aria-current="page" onClick={(event) => followLink(event, ADMIN)}>
          <Icon name="live" />
          <span>Live</span>
          {games > 0 && <b aria-label={`${games} being played`}>{games}</b>}
        </a>
      </nav>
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
            <h1>Live</h1>
            <p>Rooms and games that are open right now</p>
          </header>
          {live && <LivePage live={live} />}
        </main>
      </div>
    </div>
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
