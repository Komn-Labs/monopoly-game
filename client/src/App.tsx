import { useRef, useState } from "react";
import { DEFAULT_THEME, type ThemeId } from "@game/shared";
import { AdminPage } from "./admin/index.js";
import { CountedQuestion } from "./game/counted.js";
import { TermsQuestion } from "./game/terms.js";
import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame, type OnlineGame, type OnlineLobby } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { InviteScreen } from "./screens/InviteScreen.js";
import { CrashGuard, ProblemScreen, ServerDownScreen } from "./screens/ErrorScreens.js";
import { LegalPage } from "./screens/LegalPage.js";
import { CountedDialog } from "./screens/CountedDialog.js";
import { TermsDialog } from "./screens/TermsDialog.js";
import { OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";
import { LoadingScreen } from "./loading/LoadingScreen.js";
import { PicturesPage } from "./loading/PicturesPage.js";
import { usePictures } from "./loading/pictures.js";
import { ThemeRoot } from "./themes/ThemeRoot.js";
import { useScreenTheme } from "./game/usePhoneLayout.js";
import { useRoute } from "./route.js";
import { browserStorage, counted, useServerConnection } from "./socket.js";

/**
 * No page opens before the game's pictures are here (loading/pictures.ts), or ten seconds have
 * passed. The address says what to open (`route.ts`): `/local` is the one-screen game; the home
 * page and a room link are online play (a room's invite link opens the invite page:
 * a nickname, then Join).
 */
export function App() {
  const route = useRoute();
  const online = route.page === "home" || route.page === "room";
  // The one-screen game and the pages to read need no server. Asked here, outside the crash guard: a player whose
  // page crashed stays connected, so the seat is kept until they reload, as the crash page says.
  useServerConnection(online);
  // A crash anywhere shows a page that says so and offers a reload, never a blank screen (7.6).
  return (
    <CrashGuard>
      {route.page === "local" ? (
        <LocalApp />
      ) : route.page === "privacy" || route.page === "terms" ? (
        <ThemeRoot theme={LOBBY_THEME} remember={false}>
          <LegalPage name={route.page} />
        </ThemeRoot>
      ) : route.page === "admin" ? (
        <AdminPage view={route.view} room={route.room} />
      ) : (
        <OnlineApp code={route.page === "room" ? route.code : null} />
      )}
    </CrashGuard>
  );
}

function LocalApp() {
  const pictures = usePictures();
  // Outside the game, so a saved one with bots doesn't play on behind the loading page.
  return pictures.ready ? <LocalPage /> : <PicturesPage wait={pictures} />;
}

function LocalPage() {
  const game = useLocalGame();
  // Kept while a game is played, so leaving it offers the same theme again.
  const [picked, pickTheme] = useState<ThemeId>(game.status === "playing" ? game.state.settings.themeId : DEFAULT_THEME);
  const chosen = game.status === "playing" ? game.state.settings.themeId : picked;
  // A phone shows a game, and its setup page, in Model city; a computer's setup page changes to the one picked.
  const screenTheme = useScreenTheme(chosen);
  return (
    <ThemeRoot theme={screenTheme}>
      {game.status === "playing" ? <GameScreen key={game.gameNumber} game={game} /> : <SetupScreen setup={game} theme={chosen} onPickTheme={pickTheme} />}
    </ThemeRoot>
  );
}

/**
 * The theme the lobby is drawn in: everyone sees the same lobby, whichever
 * theme a room's host picks for its game.
 */
const LOBBY_THEME: ThemeId = "city";

/** `code`: the room the address names (a shared link), or null. */
function OnlineApp({ code }: { code: string | null }) {
  // Connects to the server while the pictures come, so nobody waits for one and then the other.
  const game = useOnlineGame();
  const pictures = usePictures();
  return pictures.ready ? <OnlinePage game={game} code={code} /> : <PicturesPage wait={pictures} />;
}

/** The page for where online play is (given, so it can be shown without a server). */
export function OnlinePage({ game, code }: { game: OnlineGame; code: string | null }) {
  const gameTheme = useScreenTheme(game.status === "playing" ? game.state.settings.themeId : LOBBY_THEME);
  if (game.status === "playing") {
    return (
      <ThemeRoot theme={gameTheme}>
        <GameScreen key={game.gameNumber} game={game} />
      </ThemeRoot>
    );
  }
  return (
    <ThemeRoot theme={LOBBY_THEME} remember={false}>
      {game.status === "waiting" ? <WaitingScreen waiting={game} /> : game.status === "outdated" ? <OutdatedScreen /> : <Lobby game={game} code={code} />}
    </ThemeRoot>
  );
}

function Lobby({ game, code }: { game: OnlineLobby; code: string | null }) {
  const { lobby, asking, terms, counting } = useQuestions(game);
  return (
    <>
      <LobbyScreen game={lobby} code={code} />
      {asking === "terms" && <TermsDialog onAnswer={terms.answer} />}
      {asking === "counted" && <CountedDialog onAnswer={counting.answer} />}
    </>
  );
}

/**
 * The ways into a seat, each only after the player has accepted the terms (game/terms.ts), and was asked whether we
 * may count them when they come back (game/counted.ts), where any answer will do. Watching needs neither.
 */
function useQuestions(game: OnlineLobby) {
  const [asking, setAsking] = useState<"terms" | "counted" | null>(null);
  const kept = useRef<{ terms: TermsQuestion; counting: CountedQuestion }>(undefined);
  const { terms, counting } = (kept.current ??= {
    terms: new TermsQuestion(browserStorage(), (open) => setAsking(open ? "terms" : null)),
    counting: new CountedQuestion(counted, (open) => setAsking(open ? "counted" : null)),
  });
  const ask = async (): Promise<boolean> => {
    if (!(await terms.ask())) return false;
    await counting.ask();
    return true;
  };
  const lobby: OnlineLobby = {
    ...game,
    mayPlay: ask,
    create: async (...room) => void ((await ask()) && (await game.create(...room))),
    join: async (...room) => void ((await ask()) && (await game.join(...room))),
    resume: async () => void ((await ask()) && (await game.resume())),
  };
  return { lobby, asking, terms, counting };
}

function LobbyScreen({ game, code }: { game: OnlineLobby; code: string | null }) {
  // An error screen first (7.6): a server that can't be reached, then a room that refused or let this tab go.
  if (game.server === "down") return <ServerDownScreen onRetry={game.retry} />;
  if (game.problem) return <ProblemScreen problem={game.problem} onWatch={(room) => void game.watch(room)} onHome={game.dismissProblem} />;
  // Getting back into this tab's own game: a loading page until it arrives, not a home page that can't be used.
  if (game.comingBack) return <LoadingScreen kind="rejoin" server={game.server} busy={game.error} onHome={game.giveUpComingBack} />;
  return code ? <InviteScreen lobby={game} code={code} /> : <HomeScreen lobby={game} />;
}
