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

| Where | What |
| --- | --- |
| `client/src/nativeApp/` | What the page does differently in the app (below). `IN_APP` (`inApp.ts`) is false on the website |
| `client/android/` | The Android project: ID, icon, colours, permissions, signing |
| `client/capacitor.config.json` | Capacitor's settings: the app's ID and name |
| `client/.env.app` | The server's address, built into the app |
| `scripts/pack-app.ts` | Puts the app's files into the website, for the app to update itself |
| `scripts/make-android-key.sh` | Makes the signing key, once |
| `.github/workflows/android-test-build.yml` | A test APK for each pull request that touches the app |
| `.github/workflows/android-release.yml` | By hand: the signed app, and sending it to Google Play |
| `server/src/worker.ts`, `APP_ORIGINS` | Lets the packed page connect |

The app's ID, `com.komnlabs.boardgame`, can't change once it is on Google Play; players don't see
it. The name and ID are written in several of these files, and `androidProject.test.ts` checks that they agree.

In `client/android/`, `capacitor.build.gradle` and `capacitor.settings.gradle` are written by Capacitor
(don't edit them), and `variables.gradle` holds the Android versions its upgrades change.

`npm run build:app` packs the game into `client/android` (Node 24). To build the app
on your own computer, then open `client/android` in Android Studio.

## From a change to players' phones

1. A change is merged into `main`. The website and the server update by themselves; Google Play gets nothing.
2. **When you want an app release:** Actions, **Android release**, **Run workflow** on `main`. Choose where it goes:

   | Where to send it | Who gets it |
   | --- | --- |
   | Nowhere, only build the files | Nobody. Download `spinit.apk` (to try) and `spinit.aab` (for Google Play) from the run |
   | Internal testing | Up to 100 people you name, usually within minutes |
   | Closed testing | A larger list of testers. Google reviews it |
   | Production (everyone) | Everyone on Google Play. Google reviews it |

3. **Release it** sends it out. **Save as a draft** waits in Play Console until you press the button there.

The run needs the key (Set up once), tests the project, signs the app and gives it the next number by itself
(`1.0.<run number>`). It releases only `main`.

**Try a version in Internal testing before Production.** To give everyone exactly the version you tried,
use **Promote release** in Play Console instead of a new run.

**Does every change need an app release?** No. The app fetches the new game by itself when the rules
change (below). Make a release when `client/android/` or a Capacitor plugin changed, when
the pages changed in a way app players should see, and now and then, so that new players start with a recent game.

A pull request that touches the app builds `spinit-test.apk` by itself (Artifacts, in the run **Android test build**). Each test APK has a new
key, so uninstall the app before installing another. An app from Google Play is signed by Google, so
it doesn't update one installed from a file, or the other way round.

## Set up once

### 1. The signing key

In the project's folder: `bash scripts/make-android-key.sh`. It makes a folder `spinit-android-key` in
your home folder. **Copy that folder somewhere safe. Never commit or send it.** This is the *upload
key*: Google checks our uploads with it, and signs the app for the players with a key of its own (Play
App Signing), so a lost upload key can be replaced by asking Google.

### 2. The secrets on GitHub

Repository, Settings, Secrets and variables, Actions, **New repository secret**, three times:

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | All the text in `ANDROID_KEYSTORE_BASE64.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | The text in `ANDROID_KEYSTORE_PASSWORD.txt` |
| `PLAY_SERVICE_ACCOUNT_JSON` | All the text in the service account's JSON file, from `{` to `}` |

### 3. The service account

1. Google Cloud, the project the account is in: enable **Google Play Android Developer API**. The account needs no role there.
2. Play Console, **Users and permissions**, **Invite new users**: the account's email (`client_email` in the
   JSON file). Under App permissions add the app with: View app information, Release to testing
   tracks, and Release to production. Nothing more.

### 4. The app in Play Console, and the first upload by hand

Google takes uploads from GitHub only for an app that already has one.

1. **Create app**: name Spinit, default language **English (United States)** (the notes from GitHub are sent as `en-US`), Game, Free.
2. Run the workflow with "Nowhere, only build the files", and download `spinit.aab`.
3. **Testing, Internal testing, Create new release**: accept Play App Signing, upload `spinit.aab`, and roll it
   out. Add your own email to the testers and open the link on your phone.
4. From then on use the workflow. Until Google has published the app once it may only take a
   **draft**: then finish the release in Play Console.

### 5. What Google asks about the app

Play Console, **Policy and programs, App content** (check the answers yourself: they are your statements):

| Question | Answer |
| --- | --- |
| Privacy policy | `https://spinit.komnlabs.com/privacy` |
| Ads | No |
| App access | Everything is open: no account or password |
| Target age | 13–15, 16–17 and 18 and over. Not younger: online play is from 13 |
| Content rating | A board game with play money. Players talk to each other by text and voice, and can be blocked and reported. No real money and no prizes |
| Data safety: collected | Player name; messages in the app; voice messages; actions in the game. All are needed to play online, for the game to work. **From step 14.12 on also** a random number ("Device or other IDs"), for analytics, optional: players agree to it with the terms and can turn it off in the privacy policy. Encrypted on the way: yes |
| Data safety: shared | No. (The other players get what a player sends them, and Cloudflare and Discord work for us; Google counts neither as sharing) |
| Data safety: deleting | Yes, on request, by email; the random number by the player, in the privacy policy. Rooms are deleted when they close |
| Government, financial or health app, news | No |

The store page also needs a 512 × 512 icon, a 1024 × 500 picture, at least two phone screenshots, and a short and a full description.

**A personal developer account made after 13 November 2023** can't publish to everyone at once: Google
first wants a closed test with at least 12 testers for 14 days in a row. Then it lets you apply for production.

## If Google Play refuses it

| Message | What to do |
| --- | --- |
| `Package not found` | The first upload by hand isn't done (step 4) |
| `The caller does not have permission` | The service account isn't invited, or lacks a permission (step 3). New permissions can take some hours |
| `Google Play Android Developer API has not been used` | Enable it (step 3.1) |
| `Only releases with status draft may be created on draft app` | Run again with "Save as a draft", then roll it out in Play Console |
| `Version code … has already been used` | Start a new run instead of running an old one again |
| `Precondition check failed` for Production | Send one to Internal testing first; and is production access granted? |
| The bundle is signed with the wrong key | The secret isn't the key of the first upload. Lost it? Play Console, App integrity, Request upload key reset |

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
  plugin, needs a new release on Google Play.
- Google Play lets an app fetch JavaScript that runs in a web view, as this does, but not native code. Keep it to the same game.

## Not done yet

- An invite link opening the app instead of the browser: needs the fingerprint of Google's signing key (Play Console, App integrity) on the website.
- Notifications: a web view has no Web Push (13.9), so the app needs Firebase and its keys.
- For the Play Store: a final icon (now a plain die), the store page's pictures and words, and someone with legal
  knowledge reading the privacy policy and terms.
