import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RegisterForm } from "@/components/RegisterForm";
import { ConcertImage } from "@/components/concert-bits";
import kit from "@/components/ui/kit.module.css";
import { safeNextPath } from "@/lib/next-path";
import styles from "../auth.module.css";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return (
    <div className={styles.split}>
      <div className={styles.stage} aria-hidden="true">
        <ConcertImage
          src="/images/show-electronic.webp"
          alt=""
          sizes="(max-width: 900px) 100vw, 52vw"
          className={styles.photo}
          priority
        />
        <div className={styles.caption}>
          <p className={styles.quote}>
            Your next night out
            <em>starts here.</em>
          </p>
          <ul className={styles.perks}>
            <li>Your tickets are saved for 2 minutes while you decide</li>
            <li>Book as many tickets as are left</li>
            <li>Never sold twice, however busy it gets</li>
          </ul>
        </div>
      </div>

      <section className={styles.panel} aria-labelledby="register-title">
        <div className={styles.inner}>
          <header>
            <p className={kit.kicker}>Join Concert Connect</p>
            <h1 id="register-title" className={kit.title}>
              Create an <em>account</em>
            </h1>
            <p className={kit.lede}>You need one to get tickets and see your bookings.</p>
          </header>
          {/* ?next= is per request; the heading above stays in the prerendered shell. */}
          <Suspense>
            <RegisterBody searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}

async function RegisterBody({ searchParams }: Pick<PageProps<"/register">, "searchParams">) {
  const next = safeNextPath((await searchParams).next);
  return (
    <>
      <RegisterForm next={next} />
      <p className={styles.switch}>
        Already have an account?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
      </p>
    </>
  );
}
