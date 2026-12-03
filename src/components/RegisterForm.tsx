"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import styles from "./AuthForm.module.css";

type Field = "name" | "email" | "password";
type Errors = { form?: ReactNode } & Partial<Record<Field, string>>;

export function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const loginHref = `/login?next=${encodeURIComponent(next)}`;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setPending(true);
    setErrors({});
    try {
      await api("/api/auth/register", {
        method: "POST",
        json: {
          name: form.get("name"),
          email,
          password,
          role: form.get("organizer") ? "ORGANIZER" : "USER",
        },
      });
    } catch (err) {
      setErrors(registerErrors(err as ApiError, loginHref));
      setPending(false);
      return;
    }

    // The account exists now; log straight in. If that fails (e.g. login paused), the login page
    // is the right next step rather than an error here.
    const res = await signIn("credentials", { email, password, redirect: false }).catch(() => null);
    router.replace(res && !res.error ? next : loginHref);
    router.refresh();
  }

  const fieldProps = (field: Field) => ({
    id: field,
    name: field,
    className: styles.input,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
  });
  const fieldError = (field: Field) =>
    errors[field] && (
      <p id={`${field}-error`} className={styles.fieldError}>
        {errors[field]}
      </p>
    );

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      {errors.form && (
        <p role="alert" className={styles.formError}>
          {errors.form}
        </p>
      )}
      <div className={styles.field}>
        <label htmlFor="name" className={styles.label}>
          Name
        </label>
        <input {...fieldProps("name")} autoComplete="name" required maxLength={100} />
        {fieldError("name")}
      </div>
      <div className={styles.field}>
        <label htmlFor="email" className={styles.label}>
          Email
        </label>
        <input
          {...fieldProps("email")}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
        {fieldError("email")}
      </div>
      <div className={styles.field}>
        <label htmlFor="password" className={styles.label}>
          Password
        </label>
        <input
          {...fieldProps("password")}
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
        <p className={styles.hint}>At least 8 characters.</p>
        {fieldError("password")}
      </div>
      <label className={styles.check}>
        <input type="checkbox" name="organizer" />
        <span>
          I organize concerts
          <span className={styles.hint}> — lets you list shows and manage their tickets</span>
        </span>
      </label>
      <button type="submit" disabled={pending} className={styles.submit}>
        {pending ? "Creating your account…" : "Create account"}
      </button>
    </form>
  );
}

function registerErrors(err: ApiError, loginHref: string): Errors {
  switch (err.code) {
    case "EMAIL_TAKEN":
      return {
        email: "An account with this email already exists.",
        form: (
          <>
            You already have an account. <Link href={loginHref}>Log in instead</Link>.
          </>
        ),
      };
    case "VALIDATION_ERROR": {
      const fields = (err.details as { fieldErrors?: Partial<Record<Field, string[]>> })
        ?.fieldErrors;
      return {
        form: "Some details need fixing.",
        name: fields?.name?.[0],
        email: fields?.email?.[0],
        password: fields?.password?.[0],
      };
    }
    case "RATE_LIMITED": {
      const minutes = err.retryAfter ? Math.ceil(err.retryAfter / 60) : null;
      return {
        form: `Too many sign-ups from this network.${minutes ? ` Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` : " Try again later."}`,
      };
    }
    case "NETWORK_ERROR":
      return { form: err.message };
    default:
      return { form: "Your account could not be created. Try again in a moment." };
  }
}
