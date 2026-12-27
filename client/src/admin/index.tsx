/** The way in for App.tsx. The admin page itself is a file of its own, which only `/admin` fetches: no player downloads it. The apps are built without it. */
import { Suspense, lazy } from "react";
import { AdminGuard } from "./AdminGuard.js";

const Page = import.meta.env.VITE_APP_SERVER ? (_: { view: string }) => null : lazy(() => import("./AdminPage.js"));

export const AdminPage = ({ view }: { view: string }) => (
  <AdminGuard>
    <Suspense>
      <Page view={view} />
    </Suspense>
  </AdminGuard>
);
