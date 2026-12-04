"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { Wordmark } from "./Wordmark";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuFor, setMenuFor] = useState(pathname);

  // Close the phone menu when the route changes (state adjusted during render, not in an effect).
  if (menuFor !== pathname) {
    setMenuFor(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const current = (href: string) => (pathname === href ? "page" : undefined);
  const onAuthPage = pathname === "/login" || pathname === "/register";
  const next = onAuthPage ? "" : `?next=${encodeURIComponent(pathname)}`;
  const organizer = session?.user.role === "ORGANIZER";

  return (
    <header className={styles.header} data-scrolled={scrolled || open} data-open={open}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} aria-label="Concert Connect, home">
          <Wordmark />
        </Link>

        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
          <span aria-hidden="true" className={styles.burger} />
        </button>

        <nav id="site-menu" aria-label="Main" className={styles.menu}>
          <ul className={styles.links}>
            <li>
              <Link href="/concerts" aria-current={current("/concerts")}>
                Concerts
              </Link>
            </li>
            {session && (
              <li>
                <Link href="/my-tickets" aria-current={current("/my-tickets")}>
                  My tickets
                </Link>
              </li>
            )}
            {organizer && (
              <li>
                <Link href="/organizer" aria-current={current("/organizer")}>
                  Dashboard
                </Link>
              </li>
            )}
          </ul>

          {/* Reserve the space while the session loads, so the bar does not jump. */}
          <div className={styles.account} data-loading={status === "loading"}>
            {status === "loading" ? null : session ? (
              <>
                <span className={styles.who}>
                  {session.user.name}
                  {organizer && <span className={styles.role}>Organizer</span>}
                </span>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => signOut({ redirectTo: "/" })}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link href={`/login${next}`} className={styles.ghost}>
                  Log in
                </Link>
                <Link href={`/register${next}`} className={styles.cta}>
                  Sign up
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
