/**
 * The privacy policy and the terms of use (SPEC.md Part 2, C5), in plain words.
 * They must stay true: a change to what the game keeps, sends or asks for
 * changes them too, with the date below. A change to the terms that players
 * must accept again also needs a new `TERMS_VERSION` (game/terms.ts).
 */
import type { ReactNode } from "react";
import { CHAT_HISTORY, REPORT_MESSAGES, VOICE_HISTORY } from "@game/shared";
import { CONTACT } from "../contact.js";
import { MIN_AGE } from "../game/terms.js";
import { GAME_NAME } from "../name.js";
import { CountedChoice } from "./CountedChoice.js";

export type LegalTextName = "privacy" | "terms";

/** The day each was last changed, as it is shown. */
const CHANGED = "29 December 2026";
export const WHO = "Komn Labs";
const COUNTRY = "Sri Lanka";
const SITE = "spinit.komnlabs.com";

const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

export const LEGAL_TITLES: Record<LegalTextName, string> = { privacy: "Privacy policy", terms: "Terms of use" };

function Privacy() {
  return (
    <>
      <p>
        This is the privacy policy of {GAME_NAME}, the board game at {SITE}, and its app. It is made and run by {WHO}, {COUNTRY} (“we”). Questions, or a
        request about your data: <Mail />.
      </p>

      <h2>In short</h2>
      <ul>
        <li>No account, no real name, no email address, no payment.</li>
        <li>No adverts and no trackers. We don’t sell your data.</li>
        <li>What you type and say goes to the others in your room. The server deletes a room’s data when the room closes.</li>
        <li>A game on one screen stays on your device.</li>
      </ul>

      <h2>What the game uses when you play online</h2>
      <Rows
        rows={[
          ["Your player name", "To show the others who you are. Any name will do: please don’t use your real one.", "Until the room closes."],
          ["Your game", "The room, its rules, each move, when it was opened and began, and a secret key that gives you your seat back.", "Until the room closes."],
          [`Written messages`, "To show them to everyone in the room, including people who only watch.", `The room’s latest ${CHAT_HISTORY}, until the room closes.`],
          ["Voice messages", "To play them to everyone in the room.", `The room’s latest ${VOICE_HISTORY}, in the server’s memory only, until the room closes or the server restarts.`],
          ["Your voice in the live chat", "To talk with the others who joined it. We don’t record or save it, and it doesn’t pass through our game server.", "Not kept."],
          [
            "Your browser’s address for notifications",
            "Only if you turn notifications on: to tell you, while you are in another app, that the game needs you.",
            "In the server’s memory only, until you leave the room, turn them off, or the server restarts.",
          ],
          ["Your internet address and browser type", "Needed to send you anything at all, and to keep the service safe and working.", "In our technical logs for up to 7 days, and scrambled in the server’s memory until it restarts, to stop abuse. We don’t save it with your game."],
          ["Your country", "Our host tells it from your internet address. The few people who run the game see it beside your name while the room is open. Other players don’t.", "In the server’s memory only, until the room closes."],
          [
            "Your visit to the pages that play online",
            "To count how many people come, and how the game is used: your country, whether you use a phone, a tablet or a computer, the website or an app, whether you opened the home page or an invite link, which of our own posts you came from if you followed its link, at what hour, and how far you came (a look, a room, a game). To count you once a day, we make a scrambled mark from your internet address and browser type. It is made in another way each day, so we can’t follow you from one day to the next.",
            "The mark until the day is over and the next visitors have come, usually the next day. The totals for good: they hold nothing about you.",
          ],
          [
            "Whether you come back, unless you turn it off",
            "To see how many players return. You agree to it together with the terms, before your first online game. Your browser then keeps a random number, and sends it when you play online. From it we keep a scrambled copy, the first and the last day you played, whether you played again 1, 7 and 30 days after the first, and which of our own posts you came from on the first day. It isn’t joined to your name, your games, your country or your internet address. If you turn it off, only that choice is kept, in your browser.",
            "Until you turn it off (below), and at most 13 months. The totals of each day for good: they hold nothing about you.",
          ],
          [
            "A record of each online game",
            "To see how games go and whether the rules are fair: when it began and ended, how it ended, how many people and bots played and from which countries, the characters and house rules, what happened on the board, why players left, and whether messages or the live chat were used. No names, no room code, and nothing you wrote or said. The countries are listed without saying who was from where.",
            "For good.",
          ],
          [
            "Counts of what happens",
            "To see what works and what doesn’t: how many rooms are opened each day, public and private, why some close without a game, why people couldn’t get into a room, how many reports there were for each reason, the most people and rooms at once, how soon players are back after a lost connection, how long answers take on the way, and how often something breaks. If a page that is online breaks, it tells our server that it did, and nothing more. They hold nothing about you.",
            "For good.",
          ],
          [
            "A report about a player",
            `The reason, the room’s code, both player names and the reported player’s last ${REPORT_MESSAGES} written messages, so that our team can judge it.`,
            "Until it is dealt with, and at most 30 days, unless the law or someone’s safety needs it longer.",
          ],
        ]}
      />
      <p>
        A room closes when its last player leaves, or about 10 minutes after everyone has lost the connection. Our host can restore its storage to
        an earlier moment for up to 30 days, so a deleted room can exist in such a copy until then; the marks of visitors, and what we keep to see whether you come back, for up to 7 days. We don’t use it for anything but repairs.
      </p>

      <h2>Counting you when you come back</h2>
      <p>
        You can play just the same without it, and change it here at any time, also before your first game. If you are under 16, ask a parent or turn it off. “Don’t count me” deletes the random number, and what we kept
        from it as soon as our server can be reached.
      </p>
      <CountedChoice />

      <h2>The microphone</h2>
      <p>
        The game asks for it only when you record a voice message or join the live chat, and turns it off when you finish. You can refuse, and play
        without it.
      </p>
      <p>
        In a private room the live chat can connect your device directly to the other players’ devices, which can then see your internet address. In
        a public room it always goes through a relay, so strangers can’t.
      </p>

      <h2>What stays on your device</h2>
      <p>
        We use no cookies. The game keeps these in your browser or app: your player name, your sound, vibration and notification choices, a game on one screen,
        your seat in an online game so that you can come back to it (with that game’s moves and player names), the players you blocked, that you
        accepted the terms, whether we count you when you come back and, if we do, the random number for it, your best score in the small game on the loading page, and the game’s own pages and pictures, so that it opens without internet. Clear the site’s data in your browser, or remove the app, to
        delete them. If your iPhone makes backups, to iCloud or to a computer, they hold these too, but not the pages and pictures, as with other
        apps: the backups are yours, and we can’t see them.
      </p>

      <h2>Who else receives it</h2>
      <ul>
        <li>
          <strong>The people in your room:</strong> your name, moves, messages and voice. They could copy or record them, so share nothing private.
          Anyone can find and watch a public room; anyone with its code can watch a private one.
        </li>
        <li>
          <strong>Our team:</strong> the few people who run {GAME_NAME} can see the rooms that are open now, also private ones, to know that the game works:
          the room’s code, the player names, their countries and who is connected. They can open a game and see its board, each player’s money, and the moves
          made last, but can’t change anything in it. They don’t see your messages there.
        </li>
        <li>
          <strong>Cloudflare</strong> runs our website, game server and voice relay for us. The game server is set up to run in Western Europe, and
          Cloudflare’s network works worldwide.
        </li>
        <li>
          <strong>Your browser’s maker</strong> (Google, Apple, Mozilla or Microsoft), if you turn notifications on: its service passes them to your
          device. They are encrypted, so it can’t read them. We send them only for a game you are in.
        </li>
        <li>
          <strong>Discord</strong> brings players’ reports to our team, in a private channel.
        </li>
        <li>
          <strong>Google Play,</strong> if you install the app from there, under Google’s own privacy policy. We add nothing of Google’s to the app.
        </li>
        <li>
          <strong>The authorities,</strong> only if the law requires it or someone is in danger.
        </li>
      </ul>
      <p>So your data can be handled outside your country, including in the European Union, the United States and {COUNTRY}.</p>

      <h2>Why we may use it</h2>
      <p>
        Most of it is needed to give you the game you asked for. Logs, limits and reports are needed to keep players and the service safe, which is
        our legitimate interest, and so is counting visits and games, to know whether the game is used, works and is fair. We count whether you come back because you agreed to it with the terms, and you can take that back at any time (above). The microphone and notifications are used only with your permission.
      </p>

      <h2>Your rights</h2>
      <p>
        Depending on where you live, you can ask us what we have about you, to correct or delete it, or to stop using it, and you can complain to
        your data protection authority. Write to <Mail />. As there are no accounts, we usually can’t tell which data is yours: please give us the
        room’s code, your player name and the time. For most of it there is a quicker way: leave the room and clear the site’s data.
      </p>

      <h2>Children</h2>
      <p>
        Online play is not for anyone under {MIN_AGE}, and we don’t knowingly use their data. If you think a child under {MIN_AGE} plays online,
        write to us.
      </p>

      <h2>Safety of the data</h2>
      <p>
        Everything between your device and the server is encrypted on the way, and so are the voices in the live chat. Only the few people who run
        the game can reach the server and the reports. No system is perfectly safe, which is one more reason why we keep so little.
      </p>

      <h2>Changes</h2>
      <p>When what we do changes, we change this page and the date on it.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <p>
        These are the rules for using {GAME_NAME}, the board game at {SITE}, and its app. It is made and run by {WHO}, {COUNTRY} (“we”). By playing online
        you accept them. If you don’t, please don’t play online.
      </p>

      <h2>Who can play online</h2>
      <p>
        You must be {MIN_AGE} or older. In some countries you also need a parent’s permission until you are older, up to 16 in parts of Europe. If
        you are under 18, please read this with a parent. A game on one screen, with no strangers and no chat, is for everyone.
      </p>

      <h2>The game</h2>
      <p>
        It is free. The money in it is play money: it is worth nothing, and can’t be bought, sold or changed for anything real. The other players
        can be people or computer players, which are marked.
      </p>

      <h2>How to behave</h2>
      <p>Your player name, your messages and your voice are your own responsibility. Don’t use the game to:</p>
      <ul>
        <li>insult, bully, threaten or follow anyone;</li>
        <li>spread hatred of people for who they are, where they come from or what they believe;</li>
        <li>share sexual content, or content that shows or praises violence or self-harm;</li>
        <li>share someone’s private information, or record someone without their agreement;</li>
        <li>pretend to be someone else, advertise, or cheat people out of anything;</li>
        <li>do anything else that is against the law;</li>
        <li>attack, overload or get round the game’s server, or use a program to play or chat for you.</li>
      </ul>

      <h2>Children’s safety</h2>
      <p>
        We allow no sexual abuse or exploitation of children of any kind: no such content, no sexual talk with or about a child, and no attempt to
        win a child’s trust to meet or harm them. When we learn of it we act on it, and report it to the authorities as the law requires. Tell us
        with “Block or report a player” in the chat (choose “A child may be in danger”), or at <Mail />, our contact for children’s safety. If a
        child is in danger now, call the police first.
      </p>

      <h2>Block and report</h2>
      <p>
        You can block any player: you then no longer see or hear them. You can report a message or a player, and our team reads each report. Please
        report only what really happened.
      </p>

      <h2>What we can do</h2>
      <p>
        If someone breaks these rules we may close their room or stop them from playing online. We don’t watch every room, and can’t promise that
        you never meet something unpleasant.
      </p>

      <h2>What is yours and what is ours</h2>
      <p>
        What you write and say stays yours. You allow us to pass it on to the others in your room, and to use it in a report, as our privacy policy
        explains. The game itself, with its name, pictures and program, is ours or used with permission. You may play it, but not copy or sell it.
      </p>

      <h2>No promises</h2>
      <p>
        We do our best, but the game is offered as it is. It can change, stop or lose a game that is being played. As far as the law allows, we are
        not responsible for losses that come from using it, or for what other players do. Nothing here takes away rights that the law gives you and
        that can’t be given up.
      </p>

      <h2>Changes and law</h2>
      <p>
        When these terms change, the date on this page changes, and after an important change you are asked to accept them again. The law of{" "}
        {COUNTRY} applies, together with the consumer protection of the country you live in.
      </p>

      <h2>Contact</h2>
      <p>
        {WHO}, {COUNTRY}: <Mail />
      </p>
    </>
  );
}

/** What is used, why, and for how long: a table on a wide page, cards on a narrow one. */
function Rows({ rows }: { rows: ReadonlyArray<readonly [ReactNode, ReactNode, ReactNode]> }) {
  return (
    <dl className="legal__rows">
      {rows.map(([what, why, kept], i) => (
        <div key={i}>
          <dt>{what}</dt>
          <dd>{why}</dd>
          <dd>
            <strong>Kept:</strong> {kept}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One of the two texts, with the day it was last changed. */
export function LegalText({ name }: { name: LegalTextName }) {
  return (
    <div className="legal">
      <p className="legal__date">Last changed: {CHANGED}</p>
      {name === "privacy" ? <Privacy /> : <Terms />}
    </div>
  );
}
