import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { LobbyScreen, OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";

import { isOnline, useRoute } from "./route.js";

/**
 * The address says what to open (`route.ts`): a room link or `?online` is online play,
 * the plain home page is still the one-screen game until 7.2 builds the home page.
 */
export function App() {
  const route = useRoute();
  return isOnline(route) ? <OnlineApp code={route.page === "room" ? route.code : null} /> : <LocalApp />;
}

function LocalApp() {
  const game = useLocalGame();
  return game.status === "playing" ? <GameScreen key={game.gameNumber} game={game} /> : <SetupScreen setup={game} />;
}

/** `code`: the room the address names (a shared link), or null. */
function OnlineApp({ code }: { code: string | null }) {
  const game = useOnlineGame();
  if (game.status === "lobby") return <LobbyScreen lobby={game} invitedTo={code} />;
  if (game.status === "waiting") return <WaitingScreen waiting={game} />;
  if (game.status === "outdated") return <OutdatedScreen />;
  return <GameScreen key={game.gameNumber} game={game} />;
}
