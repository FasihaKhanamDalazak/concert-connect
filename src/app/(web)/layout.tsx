import Link from "next/link";
import { SessionProvider } from "next-auth/react";
import { Suspense } from "react";
import { Chatbot } from "@/components/chatbot/Chatbot";
import { SiteHeader } from "@/components/SiteHeader";
import { Wordmark } from "@/components/Wordmark";
import styles from "./layout.module.css";

export default function WebLayout({ children }: LayoutProps<"/">) {
  return (
    // The session is read in the browser from /api/auth/session, like every other API call.
    <SessionProvider>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      {/* SiteHeader reads the URL (for ?next=), which is request data on dynamic routes. */}
      <Suspense fallback={<div className={styles.headerSpace} />}>
        <SiteHeader />
      </Suspense>
      <main id="main" className={styles.main}>
        {children}
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerWrap}>
          <div className={styles.footerBrand}>
            <Wordmark />
            <p>The right ticket. The right time. Every time.</p>
          </div>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <Link href="/concerts">Concerts</Link>
            <Link href="/my-bookings">My bookings</Link>
            <Link href="/organizer">For organizers</Link>
            {/* A route handler, not a page: a full page load is intended. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/api/docs">API documentation</a>
          </nav>
        </div>
      </footer>
      <Chatbot />
    </SessionProvider>
  );
}
