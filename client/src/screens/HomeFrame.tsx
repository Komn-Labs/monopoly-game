/**
 * What the home page and the invite page share, so that a friend with a link sees the same first page: the scene, the corner's
 * links, the game's name, and the column of controls under it (home.css).
 */
import type { ReactNode, Ref } from "react";
import { MAX_NAME_LENGTH } from "@game/shared";
import type { OnlineLobby } from "../game/useOnlineGame.js";
import { GAME_NAME } from "../name.js";
import { ConnectivityNote } from "./ErrorScreens.js";
import { HomeScene } from "./HomeScene.js";
import { LegalLinks } from "./LegalPage.js";
import { HOME_LOGO } from "./lobbyArt.js";
import { ResumeOffer } from "./ResumeOffer.js";

const ICONS = {
  screen: "M3 5h18v11H3zM12 16v4M8 20h8",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.6 9.4a2.5 2.5 0 1 1 3.6 2.4c-.8.4-1.2.9-1.2 1.8M12 16.6v.2",
  house: "M3.5 11.5L12 4l8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20",
  person: "M12 4.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM4.8 20c.5-4 3.3-6 7.2-6s6.7 2 7.2 6z",
  pen: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5",
  play: "M6 3.5v17L20.5 12z",
  plus: "M12 4.5v15M4.5 12h15",
  key: "M15.8 3.5a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4zM12.4 11.6L4 20v.5h3.5V18H10v-2.5h1.7",
  back: "M14.5 5L8 12l6.5 7",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z",
} as const;

export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className={`home__icon home__icon--${name}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={ICONS[name]} />
  </svg>
);

/** `open`: something is open in the controls' place, which Back closes. `install`: with the way to the home screen, at the foot. */
export function HomeFrame({ page, open = false, install = false, corner, children }: { page?: Ref<HTMLElement>; open?: boolean; install?: boolean; corner: ReactNode; children: ReactNode }) {
  return (
    <main ref={page} className={open ? "home home--open" : "home"}>
      <HomeScene />
      <div className="home__page">
        <nav className="home__corner" aria-label="More">
          {corner}
        </nav>
        <div className="home__column">
          <h1 className="home__logo">{GAME_NAME === HOME_LOGO.says ? <img src={HOME_LOGO.url} alt={GAME_NAME} width={1000} height={428} /> : GAME_NAME}</h1>
          <p className="home__tagline">Buy properties. Make deals. Own the kingdom.</p>
          <div className="home__controls">{children}</div>
          <LegalLinks install={install} short />
        </div>
      </div>
    </main>
  );
}

/** What there is to say, above the controls, so a phone shows at once why the buttons wait. `code`: only this room's own seat is offered. */
export function HomeNotes({ lobby, code }: { lobby: OnlineLobby; code?: string }) {
  return (
    <div className="home__notes">
      {lobby.comingBack && <p className="home__note">Getting back to your game…</p>}
      <ConnectivityNote server={lobby.server} />
      <ResumeOffer lobby={lobby} code={code} />
      {lobby.error && (
        <p className="error" role="alert">
          {lobby.error}
        </p>
      )}
    </div>
  );
}

export function NameBox({ name, onName, autoFocus = false }: { name: string; onName: (name: string) => void; autoFocus?: boolean }) {
  return (
    <label className="plate home__name">
      <Icon name="person" />
      <span className="home__unseen">Your name</span>
      <input value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off" autoFocus={autoFocus} spellCheck={false} placeholder="Your name" onChange={(e) => onName(e.target.value)} />
      <Icon name="pen" />
    </label>
  );
}
