/** The way in for App.tsx. The admin page itself is a file of its own, which only `/admin` fetches: no player downloads it. The apps are built without it. */
import { Suspense, lazy } from "react";
import { AdminGuard } from "./AdminGuard.js";

export interface AdminPageProps {
  /** Which page the address asks for (pages.ts). */
  view: string;
  /** The code of the one room that is opened. */
  room?: string;
}

const Page = import.meta.env.VITE_APP_SERVER ? (_: AdminPageProps) => null : lazy(() => import("./AdminPage.js"));

export const AdminPage = (props: AdminPageProps) => (
  <AdminGuard>
    <Suspense>
      <Page {...props} />
    </Suspense>
  </AdminGuard>
);
