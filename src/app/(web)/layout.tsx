import Link from "next/link";
import { SessionProvider } from "next-auth/react";
import { Suspense } from "react";
import { SessionNav } from "@/components/SessionNav";
import styles from "./layout.module.css";

export default function WebLayout({ children }: LayoutProps<"/">) {
  return (
    // The session is read in the browser from /api/auth/session, like every other API call.
    <SessionProvider>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.header}>
        <Link href="/" className={styles.wordmark}>
          SlotSync
        </Link>
        <div className={styles.nav}>
          <Link href="/concerts">Concerts</Link>
          {/* SessionNav reads the URL (for ?next=), which is request data on dynamic routes. */}
          <Suspense>
            <SessionNav />
          </Suspense>
        </div>
      </header>
      <main id="main" className={styles.main}>
        {children}
      </main>
      <footer className={styles.footer}>
        <p>SlotSync holds your seats while you check out, so no one else can take them.</p>
        {/* A route handler, not a page: a full page load is intended. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/docs">API documentation</a>
      </footer>
    </SessionProvider>
  );
}
