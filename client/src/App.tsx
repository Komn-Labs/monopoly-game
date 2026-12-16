import { useState } from "react";
import type { ThemeId } from "@game/shared";
import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { InviteScreen } from "./screens/InviteScreen.js";
import { CrashGuard, ProblemScreen, ServerDownScreen } from "./screens/ErrorScreens.js";
import { OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";
import { LoadingScreen } from "./loading/LoadingScreen.js";

import { ThemeRoot } from "./themes/ThemeRoot.js";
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
  const [picked, pickTheme] = useState<ThemeId>(game.status === "playing" ? game.state.settings.themeId : "general");
  const theme = game.status === "playing" ? game.state.settings.themeId : picked;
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

/** `code`: the room the address names (a shared link), or null. */
function OnlineApp({ code }: { code: string | null }) {
  const game = useOnlineGame();
  if (game.status === "lobby") {
    // An error screen first (7.6): a server that can't be reached, then a room that refused or let this tab go.
    if (game.server === "down") return <ServerDownScreen onRetry={game.retry} />;
    if (game.problem) return <ProblemScreen problem={game.problem} onWatch={(room) => void game.watch(room)} onHome={game.dismissProblem} />;
    // Getting back into this tab's own game: a loading page until it arrives, not a home page that can't be used.
    if (game.comingBack) return <LoadingScreen kind="rejoin" server={game.server} />;
    return code ? <InviteScreen lobby={game} code={code} /> : <HomeScreen lobby={game} />;
  }
  // The room is shown in the theme its host chose; everything before it is in General.
  if (game.status === "waiting") {
    return (
      <ThemeRoot theme={game.room.settings.themeId}>
        <WaitingScreen waiting={game} />
      </ThemeRoot>
    );
  }
  if (game.status === "outdated") return <OutdatedScreen />;
  return (
    <ThemeRoot theme={game.state.settings.themeId}>
      <GameScreen key={game.gameNumber} game={game} />
    </ThemeRoot>
  );
}
