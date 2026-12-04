"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import styles from "./SessionNav.module.css";

export function SessionNav() {
  const { data: session, status } = useSession();
  const pathname = usePathname();

  // Reserve the space so the header does not jump when the session arrives.
  if (status === "loading") return <nav aria-label="Account" className={styles.nav} />;

  if (!session) {
    const onAuthPage = pathname === "/login" || pathname === "/register";
    const next = onAuthPage ? "" : `?next=${encodeURIComponent(pathname)}`;
    return (
      <nav aria-label="Account" className={styles.nav}>
        <Link href={`/login${next}`}>Log in</Link>
        <Link href={`/register${next}`} className={styles.cta}>
          Sign up
        </Link>
      </nav>
    );
  }

  return (
    <nav aria-label="Account" className={styles.nav}>
      <Link href="/my-tickets" aria-current={pathname === "/my-tickets" ? "page" : undefined}>
        My tickets
      </Link>
      {session.user.role === "ORGANIZER" && (
        <Link href="/organizer" aria-current={pathname === "/organizer" ? "page" : undefined}>
          Dashboard
        </Link>
      )}
      <span className={styles.who}>
        {session.user.name}
        {session.user.role === "ORGANIZER" && <span className={styles.role}>Organizer</span>}
      </span>
      <button type="button" onClick={() => signOut({ redirectTo: "/" })} className={styles.out}>
        Log out
      </button>
    </nav>
  );
}
