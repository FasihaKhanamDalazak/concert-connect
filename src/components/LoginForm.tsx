"use client";

import { useRouter } from "next/navigation";
import { getSession, signIn } from "next-auth/react";
import { landingPath } from "@/lib/next-path";
import { useId, useState, type FormEvent } from "react";
import { PasswordInput } from "./ui/PasswordInput";
import kit from "./ui/kit.module.css";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Unique ids: visited pages stay mounted (hidden), so a fixed id like "email" could repeat.
  const uid = useId();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await signIn("credentials", {
        email: form.get("email"),
        password: form.get("password"),
        redirect: false,
      });
      if (res.error) {
        // The server deliberately gives one answer for a wrong email, a wrong password and a
        // paused login, so the page cannot be more specific than this.
        setError(
          "That email and password do not match. After several failed attempts, logging in is paused for a few minutes.",
        );
        return;
      }
      router.replace(landingPath(next, (await getSession())?.user.role));
      router.refresh();
    } catch {
      setError("Could not reach Concert Connect. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={kit.form}>
      {error && (
        <p role="alert" className={kit.alert}>
          {error}
        </p>
      )}
      <div className={kit.field}>
        <label htmlFor={`${uid}-email`} className={kit.label}>
          Email
        </label>
        <input
          id={`${uid}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          className={kit.input}
        />
      </div>
      <div className={kit.field}>
        <label htmlFor={`${uid}-password`} className={kit.label}>
          Password
        </label>
        <PasswordInput
          id={`${uid}-password`}
          name="password"
          autoComplete="current-password"
          required
        />
      </div>
      <button type="submit" disabled={pending} className={kit.primary}>
        {pending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
