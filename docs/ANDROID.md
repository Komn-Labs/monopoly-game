# The Android app

The game packed inside an Android app with [Capacitor](https://capacitorjs.com):
the same `client/` and `shared/` code as the website, with its files on the phone.
There is one project and no second copy of the game.

| Mode | Internet | How |
| --- | --- | --- |
| Play with bots, or several people on one phone | Not needed | The rules, bots and pictures are in the app |
| Online rooms | Needed | The app connects to the game server, and plays with people on the website too |

## Where things are

- `client/capacitor.config.json`: the app's ID and name. The ID can't change after
  the app is published. "Board Game" is a placeholder.
- `client/.env.app`: the server's address, built into the app.
- `client/src/app/`: what differs in the app. `IN_APP` is false on the website.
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

## When the rules change

The server refuses a page whose rules (`shared/src`) differ from its own. The website
reloads into the new version; the app can't, so it says "Update the app to play
online". Games with bots go on working. Build and install a new APK **from the commit
that is live**. Updating by itself is not built yet.

## Not done yet

- The app updating itself when the rules change.
- Back closes the top window or sheet first (13.2). Now it goes back a page.
- Keeping an online seat when Android closes the app: it is in `sessionStorage`, which goes with it.
- An invite link opening the app instead of the browser.
- Notifications: a web view has no Web Push (13.9), so the app needs Android's own.
- For the Play Store: the final name and icon, an AAB (`bundleRelease`), a privacy policy, terms of use,
  and a way to report and block players.
