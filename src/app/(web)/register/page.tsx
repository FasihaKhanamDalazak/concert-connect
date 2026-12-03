import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RegisterForm } from "@/components/RegisterForm";
import { safeNextPath } from "@/lib/next-path";
import styles from "../auth.module.css";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return (
    <section className={styles.panel}>
      <h1 className={styles.title}>Create an account</h1>
      <p className={styles.lede}>You need one to hold tickets and see your bookings.</p>
      {/* ?next= is per request; the heading above stays in the prerendered shell. */}
      <Suspense>
        <RegisterBody searchParams={searchParams} />
      </Suspense>
    </section>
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
