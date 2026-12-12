import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { InviteScreen } from "./screens/InviteScreen.js";
import { CrashGuard, ProblemScreen, ServerDownScreen } from "./screens/ErrorScreens.js";
import { OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";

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
  return game.status === "playing" ? <GameScreen key={game.gameNumber} game={game} /> : <SetupScreen setup={game} />;
}

/** `code`: the room the address names (a shared link), or null. */
function OnlineApp({ code }: { code: string | null }) {
  const game = useOnlineGame();
  if (game.status === "lobby") {
    // An error screen first (7.6): a server that can't be reached, then a room that refused or let this tab go.
    if (game.server === "down") return <ServerDownScreen onRetry={game.retry} />;
    if (game.problem) return <ProblemScreen problem={game.problem} onWatch={(room) => void game.watch(room)} onHome={game.dismissProblem} />;
    return code ? <InviteScreen lobby={game} code={code} /> : <HomeScreen lobby={game} />;
  }
  if (game.status === "waiting") return <WaitingScreen waiting={game} />;
  if (game.status === "outdated") return <OutdatedScreen />;
  return <GameScreen key={game.gameNumber} game={game} />;
}
