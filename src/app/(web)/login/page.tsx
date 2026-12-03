import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import { safeNextPath } from "@/lib/next-path";
import styles from "../auth.module.css";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <section className={styles.panel}>
      <h1 className={styles.title}>Log in</h1>
      <p className={styles.lede}>Pick up where you left off with your tickets.</p>
      {/* ?next= is per request; the heading above stays in the prerendered shell. */}
      <Suspense>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function LoginBody({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const next = safeNextPath((await searchParams).next);
  return (
    <>
      <LoginForm next={next} />
      <p className={styles.switch}>
        New to SlotSync?{" "}
        <Link href={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
    </>
  );
}
