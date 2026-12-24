# The Android app

The game packed inside an Android app with [Capacitor](https://capacitorjs.com):
the same `client/` and `shared/` code as the website, with its files on the phone.
There is one project and no second copy of the game, and the app shows the same
pages as the website.

| Mode | Internet | How |
| --- | --- | --- |
| "Play on one screen": against bots, or several people on one phone | Not needed | The rules, bots and pictures are in the app |
| Online rooms | Needed | The app connects to the game server, and plays with people on the website too |

## Where things are

- `client/capacitor.config.json`: the app's ID and name. The ID can't change after
  the app is published. "Board Game" is a placeholder.
- `client/.env.app`: the server's address, built into the app.
- `client/src/app/`: what differs in the app (below). `IN_APP` is false on the website.
- `scripts/pack-app.ts`: puts the app's files into the website, for the app to update itself.
- `client/android/`: the Android project: icon, colours, permissions, signing.
- `server/src/worker.ts`, `APP_ORIGINS`: lets the packed page connect.
- `.github/workflows/android.yml`: builds the APK on GitHub.

`npm run build:app` packs the game into `client/android` (Node 24). To build the APK
on your own computer, then open `client/android` in Android Studio.

## Get an APK from GitHub

1. Actions, **Android app**, **Run workflow**. A pull request that touches the app builds one by itself.
2. Open the finished run and download **board-game-android** under Artifacts. Unzip it.
3. Copy `board-game.apk` to the phone, open it, and allow installing from that source.

Without a signing key this is a test APK: each one has a new key, so uninstall the
app before installing the next. That also deletes the saved game.

## The signing key (once)

Android updates an app only with an APK signed by the same key. **Keep the file and
its password safe, with a backup. Never commit them.**

1. Make the key (needs Java). It asks for a password:
   `keytool -genkeypair -v -keystore boardgame.keystore -storetype PKCS12 -alias boardgame -keyalg RSA -keysize 4096 -validity 10000`
2. Turn the file into text: `base64 -w0 boardgame.keystore` (Linux), `base64 -i boardgame.keystore` (Mac), or in
   PowerShell `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\boardgame.keystore"))`.
3. In the repository's Settings, Secrets and variables, Actions, add
   `ANDROID_KEYSTORE_BASE64` (that text) and `ANDROID_KEYSTORE_PASSWORD`.

From then on, a run started by hand on Actions is signed with it.

## What differs in the app

- **Back** closes an open window or sheet. In an online room or game it puts the app in the
  background, so the seat is kept. From other pages it goes to the home page, and from there it
  leaves the app (`backButton.ts`).
- **The online seat** stays on the phone for 30 minutes, so it survives Android closing the
  app (`seatStorage.ts`). The server's leave rules are the same as on the website.
- **"Full screen"** isn't in the menu: an app has no address bar.
- **A new version** is fetched, not reloaded (next section).

## When the rules change

The server refuses a page whose rules (`shared/src`) differ from its own. The website
reloads into the new version. The app's files are on the phone, so it downloads the new ones
from `/app/game.zip` on the website and opens them (`UpdateScreen.tsx`, `update.ts`).

- `npm run build` makes that file on every deploy, so it always matches the server beside it.
- It uses the plugin `@capgo/capacitor-updater` (open source, MPL-2.0). Its own service, automatic
  updates and statistics are off in `capacitor.config.json`: it only talks to our website.
- If the new files don't start, the plugin goes back to the ones before. The app tries by itself once
  for each version, then shows "Try again".
- Only web files are updated this way. A change in `client/android/`, or a new Capacitor
  plugin, needs a new APK.

## Not done yet

- An invite link opening the app instead of the browser: needs the signing key's fingerprint on the website.
- Notifications: a web view has no Web Push (13.9), so the app needs Firebase and its keys.
- For the Play Store: the final name and icon, an AAB (`bundleRelease`), a privacy policy, terms of use,
  and a way to report and block players.
