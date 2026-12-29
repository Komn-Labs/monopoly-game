# Mobile: the game on phones and tablets

The plan for Phase 13 in [ROADMAP.md](../ROADMAP.md). Section 1 is what the
owner decided (interview, 22 December 2026); the rest is how it fits the game
we have. **Ravimal builds this phase**, alongside the owner's Phase 11 work
and Akindu's bots (Phase 12).

Read first: [CLAUDE.md](../CLAUDE.md) (the "On a phone" paragraph),
[docs/ARCHITECTURE.md](ARCHITECTURE.md), [SPEC.md](../SPEC.md) Part 2 (online
design) and [docs/MODEL-CITY.md](MODEL-CITY.md) (the look every phone page uses).

**The main target of the project now is mobile.** Most people who get an
invite link open it on a phone. The game must feel like a mobile game, not a
computer page squeezed onto a small screen.

## 1. What the owner decided

| Question | Decision |
| --- | --- |
| How far does it go? | **First, every page works in a phone browser** (Part A). **Then the game installs to the home screen** like an app: its own icon, full screen, no browser bar (Part B). No Play Store or App Store. *Changed 25 December 2026: an Android app too, with the game packed inside ([ANDROID.md](ANDROID.md)); and on 26 December an iPhone app ([IOS.md](IOS.md)).* |
| Which devices? | **Phones upright, phones sideways, and tablets.** |
| Which look on a phone? | **Model city only**, as 8.4 built it. General needn't work on a phone. |
| Which look on a tablet? | **The computer layout made touch-ready**: board with the panels beside it, large buttons, nothing that needs a mouse. An upright tablet gets a taller version. Both themes work on a tablet. |
| Which pages first? | **The join flow first:** a friend opens the invite link on a phone, types a name, waits in the room, plays. Then the windows inside a game, then home, setup and results. |
| What makes it a mobile game? | Already in 8.4: buzz on your turn, screen kept awake, full screen, tap the dice to roll, sheets that slide up. Added now: **gestures** (pinch and double-tap to zoom the board, long-press a tile), **coming back after switching apps**, **lighter on data and battery**, and in Part B **notifications**. |
| Switching to another app | **The same leave rules as today** (30 s after the connection is lost, an extra minute if someone presses it). The phone just **reconnects at once** on return and shows **"While you were away"**. |
| Notifications (Part B) | For **your turn**, **a trade offer to you**, **the game starting** and **your turn clock nearly out**. |
| Who decides the look of a page? | **Ravimal shows, the owner approves.** Every pull request has phone screenshots (section 6); the owner approves them before merging. |
| Size of the steps | About **a week** each (M). |

## 2. Where we start

**8.4 (22 December 2026) built the game screen for phones.** Upright, or under
540 px high, the game screen has its own layout in Model city: players along
the top, the board as wide as the phone, the latest news, and Properties,
Trade and History as sheets that slide up. Tap the dice to roll; a turn with
nothing left to do passes by itself. `npm run check:browser -- --phone` plays a
game at 390 × 844 and fails if the page scrolls or anything is cut off.

The parts: `client/src/game/usePhoneLayout.ts` (when the phone layout is on),
`screens/GameScreen.tsx` (the phone layout of the same parts),
`panels/PhoneParts.tsx`, `game/phoneFeatures.ts` (buzz, screen awake, full
screen) and `themes/city/phone.css`.

**Not phone-ready yet:**

- **Pages outside the game:** the invite page, the name field, the waiting
  room, home, the setup screen, results, the message pages and the loading
  screen. `screens/lobby.css` has a few narrow-screen rules; nobody has
  checked these pages on a phone. *Fixed in 13.1 and 13.3.*
- **Windows inside a game:** they lie over the board on a phone, but only
  some were checked on a small phone (360 × 640) or sideways. The trade window
  has two columns, and the build, sell and mortgage icons explain themselves
  only when the mouse points at them.
- **Tablets:** an upright iPad (768 × 1024) got the *phone* layout, because
  `PHONE_LAYOUT` looked only at the shape of the screen; a sideways iPad got
  the computer layout with things that need a mouse. *Fixed in 13.6.*
- **Coming back:** the page reconnects by itself only when the server closed
  the connection (`afterDisconnect` in `game/problems.ts`); after a phone
  wakes up, the events it missed play one by one, slowly.
- **Weight:** about 4 MB of pictures in `client/src/`, both themes loaded
  on every screen, and nothing measured on a phone yet.

## 3. How a mobile game feels

Every step follows these. A pull request that breaks one says why.

1. **One screen, no scrolling** in a game. Pages before the game may scroll
   only if they can't fit, and never sideways.
2. **Thumbs:** the buttons that matter are in the lower half of the screen.
   Nothing to tap is smaller than **44 × 44 px**, and taps on neighbouring
   things are at least 8 px apart.
3. **No mouse:** nothing is shown only on hover. What a tooltip says on a
   computer, a tap (or a long-press) shows on a phone.
4. **Sheets, not windows:** extra information slides up from the bottom and
   closes with a swipe down, a tap outside or its X. **The phone's Back
   button** (Android, and the back swipe) closes the top sheet or window
   instead of leaving the game. A window that waits for an answer (buy, tax,
   an auction) has no close of its own, so Back does there what it does with
   no window open.
5. **An answer to every tap within 0.1 s:** a pressed look at once, then the
   result. A short buzz on Android for important taps (roll, buy, bid),
   never for every tap.
6. **The keyboard never hides what is being typed** (the name, a room code,
   the chat, the cash in a trade). On Android the keyboard makes the page
   shorter (`interactive-widget=resizes-content` in `client/index.html`), and
   what isn't needed for typing goes away until it is long again. An iPhone
   doesn't know that setting: its keyboard lies over the page, and Safari
   scrolls the box into sight by itself. The checks can only show Android's way.
7. **Turning the phone never loses anything:** an open sheet, a half-built
   trade or a typed message stay when the phone is turned.
8. **The notch and the home bar:** nothing important under them
   (`env(safe-area-inset-*)`).
9. **Phone features, used where they help:** the share sheet for invite links
   (`navigator.share`, with Copy as the fallback), buzz, screen kept awake,
   full screen. Each is skipped where the phone can't do it, without an error.
10. **Same game everywhere:** a phone changes only how things are shown and
    touched. No rule may read the screen size (as no rule reads the theme).

## 4. The sizes we check

| Name | Size (CSS px) | Stands for |
| --- | --- | --- |
| Small phone | 360 × 640 | Cheap Android phones |
| Phone | 390 × 844 | iPhone 12 to 15 (the browser check's phone) |
| Big phone | 430 × 932 | iPhone Pro Max, big Android phones |
| Phone sideways | 844 × 390 | A phone held sideways |
| Tablet upright | 768 × 1024 | iPad |
| Tablet sideways | 1180 × 820 | iPad Air |

Browsers: **Chrome on Android** and **Safari on iPhone**. What an iPhone can't
do: buzz (it ignores `navigator.vibrate`), full screen from a page (only when
installed, Part B), notifications (only when installed, iOS 16.4 and later).

## 5. The steps

All M (about a week) except 13.10. **Part A** makes every page work in a phone
browser; **Part B** turns it into an installable app. Part B starts when Part A is
done.

### Part A: the phone browser

**13.1 Join on a phone.** (#171) The invite link opened on a phone, to the start of
the game: the invite page, typing a name (the keyboard must not cover it), the
waiting room (players, the host's settings and theme picker, chat, Start),
watching, and the "you lost connection" and "a player lost connection" states.
The host shares the link with the phone's **share sheet**. In both orientations.
Files: `screens/InviteScreen.tsx`, `InviteLink.tsx`, `LobbyPage.tsx`,
`OnlineScreens.tsx`, `RoomSettings.tsx`, `ThemePicker.tsx`, `screens/lobby.css`.
Check: `check:browser --phone` gets an online part: one page makes a room,
a second phone page joins it by the invite link, they start and play.

**Done (26 December 2026):** the waiting room and the invite page. Every button is 44 × 44 px
or more; the waiting room scrolls (up and down only) on a phone too short for it, with Start
fixed at the foot; "connection lost" no longer covers the top bar or runs into a neighbour; the
invite page keeps the name box and Join the room on the screen with the keyboard up, also sideways;
the invite button opens the share sheet (`game/shareInvite.ts`) where there is one. The browser
check's online part is `scripts/check-phone-online.ts`: two phones, the invite link, the keyboard,
the share sheet, the tap sizes at the three sizes, a game played to the end of its time.

**13.2 Windows in a game on a phone.** (#172) Every window and card fits a small
phone and works with a thumb: the property card (buy, auction, build, sell,
mortgage: what the icons explain on hover, a tap explains on a phone), the
auction, the trade builder and the offer window (one column with "You give"
and "You receive" as two tabs on a phone, or whatever fits better in the
screenshots), Income Tax, the picture cards, raising money when owing,
bankruptcy and the question windows, jail choices and the menu. The phone's
Back button closes the top window or sheet. Files: `dialogs/`,
`panels/`, `themes/city/phone.css`. Check: the browser check on a phone
also makes and answers a trade and raises money when owing.

**Done (26 December 2026):** 13.2, the windows. Everything in a window or sheet is 44 × 44 px or more
(the Income Tax and Buy cards, the auction's bids, the card's actions, the trade windows, the sheets);
the trade builder is two tabs; Back closes the top window or sheet; a game on a phone held sideways
draws its board again (`justify-items: stretch` in `themes/city/phone.css`: before, it was 0 px wide).
`scripts/check-phone-windows.ts` opens each window from a game made for it
(`scripts/phoneScenarios.ts`) and uses them.
Back closes windows on a computer too (the browser's Back button): the same loss of place, the same
fix. Escape, which our Android app sends for Back, closes only the top window too: both are one list in
`game/useBackToClose.ts`, and no window listens for keys itself. It keeps one entry in the history per
open window; after a reload with a window open that window is gone and its entry isn't, so one Back does
nothing you can see. The address changes `goTo` makes (route.ts) keep what the entry holds and are not taken for a Back.

**Found in review (27 December 2026), 13.1 to 13.5:** a sheet took the focus back at every change of the
game, so the keyboard closed while typing in the chat; it takes it once, and gives it back to its opener.
Pressing something on a sheet opens it in front, with the sheet closed, also over a Buy window. A message
or a trade half written stays when another window comes over it, and an offer that comes in takes the keyboard from nobody. With the keyboard up the trade, setup and
invite pages keep the box being typed in. A room for five or six has its seats in rows of three. The
invite page says which room at every size, and the loading page fits what the browser's own bars leave of a small phone. A
turn that is over but for passing it waits while the player looks around (zoomed in, or in a sheet), and
now there is an End turn to press; the vote to kick who doesn't play shows on a phone too, where before
only the computer page had it. Turned while zoomed, the board keeps its limits. A
connection lost at the moment of joining gives the same seat at the next try (`ticket` in `room:join`).

**Done (26 December 2026):** 13.4, coming back. See ROADMAP.md 13.4 for what it does; the browser check
(`scripts/check-phone-online.ts`) leaves a phone away three ways.

**Done (26 December 2026):** 13.5, gestures and board zoom: see ROADMAP.md 13.5; the check is
`scripts/check-phone-gestures.ts`. A tap on a tile still opens its card; the long press is for a finger that is
already looking around a zoomed board.

**13.3 Home, setup, results and message pages on a phone.** (#173) The home page
(make a room, join by code, the public room list), the setup screen for a game
on one phone passed around, the results page (winner, places, money, the graph),
the message pages and the loading screen. **Needs first:** the owner's 11.7
and 11.8, which rebuild the setup and results pages. If they aren't merged
yet, do 13.4 first. Files: `screens/HomeScreen.tsx`, `SetupScreen.tsx`,
`ResultsScreen.tsx`, `ErrorScreens.tsx`, `results/`, `loading/`. Check: the
phone browser check starts from the home page and ends on the results page.
**Done so far:** the setup screen (23 December 2026, before 11.7 at the
owner's request): on a phone `SetupScreen.tsx` draws a screen of its own
(`.setup-phone` in `themes/city/phone.css`), and the phone browser check
checks it fits and that a tap on a piece works. When 11.7 rebuilds the setup
page, keep that working.
*Built 26 December 2026, before 11.8:* the other pages, in `screens/pages-phone.css`, checked by
`scripts/check-phone-pages.ts`. When 11.8 rebuilds the results page, keep that check passing.
Not tried on a real phone yet.

**13.4 Coming back after switching apps.** (#174) The leave rules don't change
(section 1). What changes: when the page becomes visible again
(`visibilitychange`, `pageshow`, `online`), it reconnects **at once**, not
after a delay; the moves it missed are not played one by one but jump to the
end, and a **"While you were away"** sheet says what happened (who bought
what, money paid to and by you, offers to you, whose turn it is) and, if it is
your turn, how much time is left. A local game is saved when the page is
hidden. Files: `game/useOnlineGame.ts`, `game/problems.ts`,
`game/usePlayback.ts`, `game/eventQueue.ts` (a quick catch-up), a new
`panels/AwaySheet.tsx`. Check: unit tests for the summary; the browser
check hides and freezes the page (DevTools `Page.setWebLifecycleState`) for
20 s during another player's turn and checks it comes back, caught up, with
the same money as the engine.

**13.5 Gestures and board zoom.** (#175) **Pinch** or **double-tap** to zoom into
the board, drag to look around, and it **zooms back out by itself** when a
piece moves or a card opens. **Long-press** a tile for its card. Swipe the
player row when six players don't fit. The browser's own gestures don't get in
the way (`touch-action`, `overscroll-behavior`: no pull-to-refresh or page
zoom in a game). Files: a new `game/useBoardZoom.ts`, `board/`,
`panels/PhoneParts.tsx`. Check: unit tests for the zoom limits; the browser
check pinches with DevTools touch events and the board stays inside the
screen.

**13.6 Tablets.** (#176) A tablet gets the **computer layout, touch-ready**:
`PHONE_LAYOUT` changes so an upright tablet is no longer a phone (a width
rule, not only the shape); an upright tablet gets a taller version (the board
on top, the panels under it, or what fits best in the screenshots); with a
touch screen (`pointer: coarse`) buttons are large, tooltips open on a tap,
and the dice can be tapped as on a phone. Both themes work. Files:
`game/usePhoneLayout.ts`, `themes/tablet.css`, `panels/TapTips.tsx`. Check:
`check:browser --tablet` in both orientations. *Built 26 December 2026;
not tried on a real tablet yet.*
Found in review (27 December 2026): online, on a page up to 1260 px wide with the panels beside the board
(`CHAT_FOLDED`: an iPad sideways, a small laptop), the chat took the width the board needed. There it is a
button in the menu now, which opens it as a sheet. In a trade the cash box and its steps stay whole and
44 px high for a finger; on a short upright page (two thirds of an iPad, the keyboard up) the board is too small
for that window, so it is as wide as the page there. The tablet check plays online at every size, and trades there.

**13.7 Lighter on data and battery.** (#177) **Measure first**, on a mid-range
Android phone (or Chrome's phone emulation with slow 4G and a slower
processor): how many KB the first page loads, how long until it can be
tapped, and frames per second while the dice roll and pieces move. Write the
numbers in this file, then fix the biggest: pictures as WebP in the sizes a
phone shows; a phone loads only the Model city pictures; the results page,
confetti and voice chat load only when needed; fonts only with the letters we
use; animations and timers stop while the page is hidden; fewer effects
with the phone's data saver (`navigator.connection.saveData`) or reduced
motion. Set a budget (for example: the first page under 500 KB on a phone,
tappable within 3 s on slow 4G) and let `check:pr` fail when the built page
grows past it. Files: `client/vite.config.ts`, `client/src/assets/`,
`themes/`, a new `scripts/check-size.ts`. Check: the numbers before and after
are in this file; the size check fails when a large picture is added on
purpose. **It replaces 8.6 Speed** (#62, closed): check the computer too.

*Built 26 December 2026.* Measured with `npm run check:size -- --time`: Chrome's phone emulation (390 × 844), slow 4G
(1.44 Mbps, 563 ms), a processor four times slower, a phone that was never here. Not on a real phone yet.

| | Before | After |
| --- | --- | --- |
| Home page: what must come first | 1977 KB | 391 KB |
| Home page can be used after | 12.9 s | 3.5 s |
| A game of three: what must come before the dice | 2028 KB | 1159 KB |
| A game can be played after | 13.0 s | 9.7 s |
| A game, with the walking pieces and all that comes behind | 7845 KB | 3908 KB |
| Frames a second while the dice roll and a piece moves | 47 | 47 |

What a home page visit leaves out of its 391 KB comes behind it, without holding it up. The budgets are in
`scripts/check-size.ts`, a little over these numbers. It measures an upright phone only: a tablet and a
computer get larger pictures.

Since 11.11 (28 December 2026) the home page is a new one: 428 KB must come first, 138 KB of it its pictures. They are AVIF, half
the size of the same in WebP; every browser the page is built for shows them.

- **Not split:** all the game's own screens, with the results page and the confetti, are 26 KB of the 189 KB of code. Fetched
  apart, they would be missing for a player whose internet goes before they have come, in the one game that works
  without it.
- **Fonts** hold the Latin letters only already, and players type names in them.

### Part B: the installable app

**13.8 Install to the home screen.** (#178) A web app manifest (name, short name,
icons including a maskable one, colours, `display: standalone`), Apple's
home-screen icon and colours, and a **service worker** that keeps the page and
its pictures, so the app opens at once and a **game on one phone works
without a connection**. When a new version is out, a small "New version:
Update" bar instead of an error (it works with the server's version check).
**Install** in the menu: Chrome's own prompt on Android; on an iPhone, a sheet
that shows how (Share, then Add to Home Screen). Opened from the home screen
there is no browser bar, so the game's own Back must be enough everywhere.
The app's name comes from one place: `GAME_NAME` in
`client/src/name.ts`. Files: `client/public/`
(manifest, icons), `client/vite.config.ts`, a new `client/src/app/`
(service worker, install, update). Check: Chrome's installability check passes
in the browser check; with the network off, a game on one phone loads and plays.

*Built 26 December 2026.* How it works: docs/ARCHITECTURE.md, "The game kept on the phone". `npm run check:app` checks it.

- **What is kept.** For everyone the page, and the pictures it has fetched itself: 67 KB more than without. All the pieces of a
  game (another 1.7 MB) only for who opens "Play on one screen", has the game on their home screen, or is known to be on
  Wi-Fi; never with the data saver.
- **Back.** Every page has its own way to the home page. A game on one screen had none that kept the game: its menu has
  "Home page" now. Online the way out is the game's own, as before.
- **The icon** is the die of the browser's tab, as in the Android app (`client/public/icons/`): the owner may give another.
- **Still to do by hand:** install it on a real Android phone and a real iPhone. The iPhone's part was only seen in Chrome that
  says it is an iPhone.

**13.9 Notifications.** (#179) With the player's permission, a notification when
**it is your turn**, **someone offers you a trade**, **the host starts the
game**, and **your turn clock is nearly out** (20 s left), sent only while
the page is hidden. Tapping it opens the game. Ask for permission at a good
moment (after joining a room, from a button that says why), never on load;
turn it off in the menu. On an iPhone it works only in the installed app
(13.8), so the menu says so there. How: Web Push. The server already follows
every game for the turn clock (CLAUDE.md, rule 5), so it knows when to send;
it never decides a rule. Each seat may hold one push subscription, kept in
the room's memory with the seat and dropped when the seat or the room goes.
The keys (VAPID) are secrets of the Cloudflare Worker. Files: a new
`server/src/push.ts`, `server/src/connections.ts`, `shared/src/protocol.ts`,
a new `client/src/app/notifications.ts`. Check: server tests with a stand-in
sender (sent at the four moments, never while the page is visible, never
after the seat goes); a real Android phone and an installed iPhone get them.

*Built 27 December 2026.* How it works: docs/ARCHITECTURE.md, "Notifications". `npm run check:notify` checks it with real ones.

- **Where:** a bell in the waiting room's top bar opens a sheet that says what it is for, with one button; the game's menu has
  "Notifications on" or "off"; "While you were away" offers it to who has just missed something.
- **In the waiting room** the seat of who turned them on (not the host's) is kept 3 minutes after the connection is lost, not 30 s: a phone soon
  cuts off a page behind another app, and they wait there to hear that the game starts. In the game the leave rules are as they were.
- **Tapped** with the room's page closed, it opens the room's page with "Go back to your game": no page takes a seat by itself.
- **Still to do by hand:** a real Android phone, an iPhone with the game on its home screen, and the two keys on the live server
  (README.md). Until the keys are there the page shows no bell.

**13.10 Checks and playtest** (#180) (S). `check:pr` and CI play on a small phone,
a phone sideways and a tablet, and the phone online join, besides today's
phone check. Then a **playtest on real phones**: four people, Android and
iPhone, a whole online game, with app switching, an installed app and
notifications. Every problem found is fixed or gets its own issue. **Done when
the owner plays a whole game on a phone and signs it off.**

*The checks are built (27 December 2026); the playtest is still to do.* Its sheet, to fill in: [docs/PLAYTEST.md](PLAYTEST.md).

- **The sizes:** `check:pr` and CI already played on a phone, on tablets and online on two phones, since 13.1 to 13.6. New: the
  game itself goes on at four sizes, one after the other: phone, small phone, sideways and big phone (430 × 932). The check
  stays at each until the game has moved there, and fails if it stops, scrolls or is cut off at any of them. Online, both phones
  turn sideways halfway.

## 6. How Ravimal works

- One branch and one pull request per step, from an up-to-date `main`, as in
  CLAUDE.md. Before each step, pull `main`: the owner's Phase 11 changes the
  same pages.
- **Screenshots in every pull request**, at the sizes in section 4 that the
  step touches (at least small phone, phone and phone sideways), with the
  theme each was taken in. The owner approves them before merging; if a
  picture shows a better layout than this plan describes, follow the picture
  and say so under "Differs from the issue".
- `npm run check:browser -- --phone --keep` leaves its screenshots in a
  scratch folder: a quick way to get them.
- Test on a real phone too: run the server (`npm run dev -w @game/server`)
  and the page with `npx -w @game/client vite --host`, then open the Network
  address Vite prints on a phone in the same Wi-Fi (the page passes the
  server's messages on, so only the page needs to be reachable).
- **Who changes which files:** Phase 13 owns `themes/city/phone.css`,
  `PhoneParts.tsx`, `phoneFeatures.ts`, `usePhoneLayout.ts` and everything new
  it adds. In files Phase 11 is also changing (`screens/`, `lobby.css`,
  `game.css`), keep phone rules in `@media` blocks or the phone files, and
  say in the pull request which shared files it touches.
- Bots (Phase 12) will add a robot mark to player cards and the waiting
  room; the phone layout must keep room for it.

## 7. Not decided yet

- **The app's name and icon** (13.8): the game has no final name yet.
- **App stores** are out for now. If the owner wants them later, the
  installable app of Part B can be wrapped for them.
