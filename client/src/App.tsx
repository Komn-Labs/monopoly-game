import { useLocalGame } from "./game/useLocalGame.js";
import { useOnlineGame } from "./game/useOnlineGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { LobbyScreen, OutdatedScreen, WaitingScreen } from "./screens/OnlineScreens.js";
import { SetupScreen } from "./screens/SetupScreen.js";

/** `?online` in the address opens online play; otherwise the one-screen game. */
const online = new URLSearchParams(window.location.search).has("online");

export function App() {
  return online ? <OnlineApp /> : <LocalApp />;
}

function LocalApp() {
  const game = useLocalGame();
  return game.status === "playing" ? <GameScreen key={game.gameNumber} game={game} /> : <SetupScreen setup={game} />;
}

function OnlineApp() {
  const game = useOnlineGame();
  if (game.status === "lobby") return <LobbyScreen lobby={game} />;
  if (game.status === "waiting") return <WaitingScreen waiting={game} />;
  if (game.status === "outdated") return <OutdatedScreen />;
  return <GameScreen key={game.gameNumber} game={game} />;
}
