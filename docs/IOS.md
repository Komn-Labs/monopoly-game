# The iPhone app

The same page as the website and the [Android app](ANDROID.md), packed inside an iPhone app with
[Capacitor](https://capacitorjs.com). There is no second copy of the game: `client/` and `shared/`
are used as they are, games with bots need no internet, and online rooms use the same server.

**Why Capacitor and not Expo:** Expo makes React Native apps, whose screens aren't web pages. Every
screen, the board and its styles would have to be written again, and kept beside the website's.
Capacitor already packs this page for Android, so the iPhone only adds a small project.

## Where things are

| Where | What |
| --- | --- |
| `client/ios/App/App/` | The app: icon, name, start screen, the microphone's reason (`Info.plist`) |
| `client/ios/App/AppUITests/` | Plays the app by touch on a simulator |
| `client/ios/App/CapApp-SPM/` | Written by Capacitor from the plugins. Don't edit it |
| `client/capacitor.config.json`, `client/.env.app`, `client/src/nativeApp/` | Shared with Android ([ANDROID.md](ANDROID.md)) |
| `.github/workflows/ios-test-build.yml` | Tests and builds the app on a Mac at GitHub |

The app needs iOS 16 or later. `npm run build:ios` packs the game into `client/ios`, and works on Linux
and Windows. Building the app itself needs a Mac with Xcode 27 (Capacitor 9 asks for it): GitHub's,
or your own (`npm run build:ios`, then open `client/ios/App/App.xcodeproj`).

## Try it on your iPhone

### 1. Get the app

A pull request that changes the app itself runs **iPhone test build** (`client/ios/`, `client/src/nativeApp/`, `client/.env.app` or
`client/capacitor.config.json`); a change to a page alone doesn't. If a page loses words that the simulator's test presses, a test
in CI says so. To try a page on an iPhone all the same, start it by hand (Actions, **iPhone test build**, **Run workflow**). Open the run. Under **Artifacts**:

- `spinit-test-ipa`: the app for a real iPhone, talking to the real server. Unzip it to get `spinit-test.ipa`.
- `iphone-screenshots`: what the simulator showed while the tests played.

### 2. Put it on the phone

An iPhone only opens an app signed for it. The file isn't signed, so a tool on your computer signs it
with an Apple Account and installs it. No Mac and no paid account are needed.

| Your computer | Tool |
| --- | --- |
| Linux (also Windows and Mac) | [iloader](https://github.com/nab138/iloader) (open source, MIT). On Ubuntu: `sudo apt install usbmuxd`, then the `.deb` from its Releases page |
| Windows or Mac | iloader, or [Sideloadly](https://sideloadly.io) |

1. Connect the iPhone by cable, unlock it and tap **Trust**.
2. In the tool, sign in with an Apple Account, choose the iPhone, and import `spinit-test.ipa`.
   These tools aren't Apple's and need the account's password: **use a spare Apple Account**, not your main one.
3. On the iPhone: Settings, General, **VPN & Device Management**, your account, **Trust**.
4. Settings, Privacy & Security, **Developer Mode**, on. The phone restarts. (It appears once an app like this is installed.)

With a free account the app stops opening **after 7 days**: install it again the same way, and the saved
game stays. Apple also allows only 3 such apps on a phone. A paid account (below) has neither limit.

### 3. What to check

The simulator tests cover the rest; these need a real phone:

- [ ] In flight mode, a game with bots plays, and is still there after closing the app.
- [ ] Online: make a room, and a friend on the website joins by its link. Play a few turns.
- [ ] Record a voice message, and hear the friend's. Join the live chat, and hear each other.
- [ ] Switch to another app for half a minute and come back: the game goes on.
- [ ] Nothing is hidden behind the notch or the line at the bottom, upright and sideways.
- [ ] A swipe from the left edge closes a window, and goes back from a game on one screen.

## What differs from Android

- **Back** is a swipe from the left edge of the screen. In an online room it does nothing, so the seat is
  safe: an iPhone app can't put itself in the background (`backButton.ts`).
- **No buzz**: iPhones don't let a page vibrate. The setting isn't shown.
- **The ringer switch** on silent also silences the game's sounds, as in most games.
- **Backups:** what the game keeps (a saved game, the player's name and choices) is in the iPhone's own backups, to iCloud or a computer, so it
  moves to a new iPhone. That is what iOS does by itself and what
  [Apple advises](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup) for data a player
  made. The privacy policy says so. The downloaded game files are left out, as they can be fetched again. (On Android backups are off.)
- **iPhone only** for now. On an iPad it runs as an iPhone app, though the page itself has a layout for tablets since 13.6.

When the rules change, the app fetches the new game from the website, exactly as on Android
([ANDROID.md, When the rules change](ANDROID.md#when-the-rules-change)). Apple's agreement (3.3.1) allows this
for JavaScript as long as the app stays what Apple reviewed. A change in `client/ios/` or a new plugin needs a new app.

## Later: TestFlight and the App Store

Not built yet, because it needs the owner's paid **Apple Developer Program** membership (99 US dollars a year):

1. Join the program, and make the app in App Store Connect with the ID `com.komnlabs.boardgame`.
2. An App Store Connect API key as GitHub secrets, and a workflow **iPhone release** beside **Android release**, that signs
   the app and sends it to **TestFlight**. Testers then install it from Apple's TestFlight app, with no cable; a build lasts 90 days.
3. For the App Store: privacy answers (the same facts as [Google's](ANDROID.md#5-what-google-asks-about-the-app)), age rating, screenshots, and
   "Apple" beside "Google Play" in the privacy policy.

What Apple's review looks at in a game like this ([guidelines](https://developer.apple.com/app-store/review/guidelines/)):

- **1.2, players' messages and voice:** filtering, reporting, blocking and a contact address. Reporting, blocking and the address are
  there. Nothing filters bad words yet: that has to be built first.
- **4.2, more than a website in an app:** say in the review notes that games with bots play with no internet.
- **2.5.2, downloaded code:** updates must stay the same game.

## Not done yet

- An invite link opening the app instead of the browser: needs the paid account (Associated Domains).
- Notifications: the website has them (13.9), but an app's window has no Web Push. They need the paid account and Apple's push service.
- A final icon: now the same plain die as on Android.
