import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { offer } from "./app/useApp.js";
import { IN_APP } from "./nativeApp/inApp.js";
import "./styles.css";
import "./effects.css";
import "./themes/city/city.css";
import "./themes/game.css";
import "./themes/lastEncore/lastEncore.css";
import "./themes/kingdom/kingdom.css";
import "./themes/city/phone.css";
import "./themes/tablet.css";
import "./dog/dog.css";
import "./loading/loading.css";
import "./screens/lobby.css";
import "./screens/room.css";
import "./screens/night.css";
import "./screens/home.css";
import "./dialogs/safety.css";
import "./screens/legal.css";
import "./screens/pages-phone.css";
import "./app/app.css";
import "./themes/smooth.css";

if (IN_APP) void import("./nativeApp/start.js");
// Chrome makes its offer to install once, and may make it before anything is drawn.
else offer.listen(window);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
