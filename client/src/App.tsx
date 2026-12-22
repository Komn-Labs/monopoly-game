import { useState } from "react";
import { DEFAULT_THEME, type ThemeId } from "@game/shared";
import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame, type OnlineGame, type OnlineLobby } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { InviteScreen } from "./screens/InviteScreen.js";
import { CrashGuard, ProblemScreen, ServerDownScreen } from "./screens/ErrorScreens.js";
import { OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";
import { LoadingScreen } from "./loading/LoadingScreen.js";
import { ThemeRoot } from "./themes/ThemeRoot.js";
import { useScreenTheme } from "./game/usePhoneLayout.js";
import { useRoute } from "./route.js";

/**
 * The address says what to open (`route.ts`): `/local` is the one-screen game; the home
 * page and a room link are online play (a room's invite link opens the invite page:
 * a nickname, then Join).
 */
export function App() {
  const route = useRoute();
  // A crash anywhere shows a page that says so and offers a reload, never a blank screen (7.6).
  return <CrashGuard>{route.page === "local" ? <LocalApp /> : <OnlineApp code={route.page === "room" ? route.code : null} />}</CrashGuard>;
}

function LocalApp() {
  const game = useLocalGame();
  // Kept while a game is played, so leaving it offers the same theme again.
  const [picked, pickTheme] = useState<ThemeId>(game.status === "playing" ? game.state.settings.themeId : DEFAULT_THEME);
  const chosen = game.status === "playing" ? game.state.settings.themeId : picked;
  // A phone shows a game in Model city; the setup page keeps the one picked.
  const screenTheme = useScreenTheme(chosen);
  const theme = game.status === "playing" ? screenTheme : chosen;
  return (
    <ThemeRoot theme={theme}>
      {game.status === "playing" ? (
        <GameScreen key={game.gameNumber} game={game} />
      ) : (
        <SetupScreen setup={game} theme={theme} onPickTheme={pickTheme} />
      )}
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
  return <OnlinePage game={useOnlineGame()} code={code} />;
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
  // An error screen first (7.6): a server that can't be reached, then a room that refused or let this tab go.
  if (game.server === "down") return <ServerDownScreen onRetry={game.retry} />;
  if (game.problem) return <ProblemScreen problem={game.problem} onWatch={(room) => void game.watch(room)} onHome={game.dismissProblem} />;
  // Getting back into this tab's own game: a loading page until it arrives, not a home page that can't be used.
  if (game.comingBack) return <LoadingScreen kind="rejoin" server={game.server} />;
  return code ? <InviteScreen lobby={game} code={code} /> : <HomeScreen lobby={game} />;
}
