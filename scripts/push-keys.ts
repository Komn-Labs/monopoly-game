/**
 * Makes the key pair the server signs notifications with (13.9): `npm run push:keys`. Run once, by the game's owner, for the one
 * live server. The secret one goes straight into Cloudflare and into no file: README.md, "Notifications".
 * New keys later mean that every browser's address is made anew, which the page does by itself at the next room.
 */
import { newPushKeys } from "../server/src/push.js";

const { publicKey, privateKey } = await newPushKeys();
console.log(`VAPID_PUBLIC_KEY   ${publicKey}\nVAPID_PRIVATE_KEY  ${privateKey}\n\nThe second is a secret: whoever has it can send notifications in the game's name.\nTo put each into the live server: npx wrangler secret put VAPID_PUBLIC_KEY, then npx wrangler secret put VAPID_PRIVATE_KEY`);
