import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { InviteScreen } from "./screens/InviteScreen.js";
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
  return route.page === "local" ? <LocalApp /> : <OnlineApp code={route.page === "room" ? route.code : null} />;
}

function LocalApp() {
  const game = useLocalGame();
  return game.status === "playing" ? <GameScreen key={game.gameNumber} game={game} /> : <SetupScreen setup={game} />;
}

/** `code`: the room the address names (a shared link), or null. */
function OnlineApp({ code }: { code: string | null }) {
  const game = useOnlineGame();
  if (game.status === "lobby") return code ? <InviteScreen lobby={game} code={code} /> : <HomeScreen lobby={game} />;
  if (game.status === "waiting") return <WaitingScreen waiting={game} />;
  if (game.status === "outdated") return <OutdatedScreen />;
  return <GameScreen key={game.gameNumber} game={game} />;
}
