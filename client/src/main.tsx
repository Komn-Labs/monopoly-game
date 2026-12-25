import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { IN_APP } from "./app/packaged.js";
import "./styles.css";
import "./effects.css";
import "./themes/city/city.css";
import "./themes/city/phone.css";
import "./dog/dog.css";
import "./loading/loading.css";
import "./screens/lobby.css";
import "./screens/room.css";
import "./screens/night.css";
import "./dialogs/safety.css";
import "./screens/legal.css";
import "./themes/smooth.css";

if (IN_APP) {
  void import("./app/backButton.js").then(({ listenForBack }) => listenForBack());
  void import("./app/update.js").then(({ gameStarted }) => gameStarted());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
