import { useLocalGame } from "./game/useLocalGame.js";
import { GameScreen } from "./screens/GameScreen.js";
import { SetupScreen } from "./screens/SetupScreen.js";

export function App() {
  const game = useLocalGame();
  return game.status === "playing" ? <GameScreen game={game} /> : <SetupScreen setup={game} />;
}
