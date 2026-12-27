/** The way in for App.tsx. The admin page itself is a file of its own, which only `/admin` fetches: no player downloads it. The apps are built without it. */
import { Suspense, lazy } from "react";

const Page = import.meta.env.VITE_APP_SERVER ? () => null : lazy(() => import("./AdminPage.js"));

export const AdminPage = () => (
  <Suspense>
    <Page />
  </Suspense>
);
