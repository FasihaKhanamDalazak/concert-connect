import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import { ConcertImage } from "@/components/concert-bits";
import kit from "@/components/ui/kit.module.css";
import { safeNextPath } from "@/lib/next-path";
import styles from "../auth.module.css";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className={styles.split}>
      <div className={styles.stage} aria-hidden="true">
        <ConcertImage
          src="/images/show-indie-pop.webp"
          alt=""
          sizes="(max-width: 900px) 100vw, 52vw"
          className={styles.photo}
          priority
        />
        <div className={styles.caption}>
          <p className={styles.quote}>
            The lights are going down.
            <em>Don&rsquo;t miss it.</em>
          </p>
        </div>
      </div>

      <section className={styles.panel} aria-labelledby="login-title">
        <div className={styles.inner}>
          <header>
            <p className={kit.kicker}>Welcome back</p>
            <h1 id="login-title" className={kit.title}>
              Log <em>in</em>
            </h1>
            <p className={kit.lede}>Pick up where you left off with your tickets.</p>
          </header>
          {/* ?next= is per request; the heading above stays in the prerendered shell. */}
          <Suspense>
            <LoginBody searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}

async function LoginBody({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const next = safeNextPath((await searchParams).next);
  return (
    <>
      <LoginForm next={next} />
      <p className={styles.switch}>
        New to Concert Connect?{" "}
        <Link href={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
    </>
  );
}
