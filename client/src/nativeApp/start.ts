/** What the app does when its page opens, before anything is drawn. Only the app loads this (main.tsx). */
import { listenForBack } from "./backButton.js";
import { gameStarted } from "./update.js";

listenForBack();
gameStarted();
