/**
 * The service worker (13.8): built on its own as `/sw.js` (client/appFiles.ts), and started by updates.ts on the website only.
 * What it does is in kept.ts, and for notifications in notices.ts (13.9). It imports nothing the page imports, so that it stays one small file.
 */
import type { Notice } from "@game/shared";
import { Kept, type Build } from "./kept.js";
import { arrived, tapped } from "./notices.js";

/** What the page asks of it (updates.ts). */
export type Ask = { ask: "takeOver" } | { ask: "keep"; paths: string[] } | { ask: "forgetPage" };

/** The part of a service worker's world this uses: TypeScript can't have the page's and the worker's types in one project. */
interface Later {
  waitUntil(done: Promise<unknown>): void;
}
declare const self: {
  caches: CacheStorage;
  location: Location;
  clients: { claim(): Promise<void> } & Parameters<typeof tapped>[1];
  registration: ServiceWorkerRegistration;
  skipWaiting(): Promise<void>;
  addEventListener(name: "install" | "activate", run: (event: Later) => void): void;
  addEventListener(name: "fetch", run: (event: Later & { request: Request; respondWith(answer: Promise<Response>): void }) => void): void;
  addEventListener(name: "push", run: (event: Later & { data: { json(): Notice } | null }) => void): void;
  addEventListener(name: "notificationclick", run: (event: Later & { notification: Notification }) => void): void;
  addEventListener(name: "message", run: (event: Later & { data: Ask; ports: readonly MessagePort[] }) => void): void;
};
/** Written in as the page is built. */
declare const __BUILD__: Build;

const kept = new Kept(self.caches, (request, how) => fetch(request, how), __BUILD__);

self.addEventListener("install", (event) => event.waitUntil(kept.install()));

self.addEventListener("activate", (event) => event.waitUntil(kept.takeOver().then(() => self.clients.claim())));

self.addEventListener("fetch", (event) => {
  const answer = kept.answer(event.request, self.location.origin);
  if (answer) event.respondWith(answer());
});

self.addEventListener("message", (event) => {
  const { data, ports } = event;
  if (data.ask === "takeOver") event.waitUntil(self.skipWaiting());
  if (data.ask === "keep") event.waitUntil(kept.keep(data.paths));
  if (data.ask === "forgetPage") event.waitUntil(kept.forgetPage().then(() => ports[0]?.postMessage("done")));
});

self.addEventListener("push", (event) =>
  event.waitUntil(
    arrived(() => event.data!.json(), self.clients).then((shown) => {
      if (!shown) return;
      const { title, body, tag, path } = shown;
      // `renotify`: the next turn is heard as well as the first. (Not in TypeScript's types: Safari and Firefox don't have it.)
      return self.registration.showNotification(title, { body, tag, renotify: true, icon: "/icons/app-192.png", badge: "/icons/badge-96.png", data: path } as NotificationOptions);
    }),
  ),
);

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(tapped(event.notification.data as string, self.clients));
});
