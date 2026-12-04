"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { landingPath } from "@/lib/next-path";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { PasswordInput } from "./ui/PasswordInput";
import kit from "./ui/kit.module.css";
import styles from "./RegisterForm.module.css";

type Field = "name" | "email" | "password";
type Errors = { form?: ReactNode } & Partial<Record<Field, string>>;

export function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const loginHref = `/login?next=${encodeURIComponent(next)}`;
  // Unique ids: visited pages stay mounted (hidden), so a fixed id like "email" could repeat.
  const uid = useId();
  const idOf = (part: string) => `${uid}-${part}`;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setPending(true);
    setErrors({});
    const role = form.get("organizer") ? "ORGANIZER" : "USER";
    try {
      await api("/api/auth/register", {
        method: "POST",
        json: {
          name: form.get("name"),
          email,
          password,
          role,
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
    router.replace(res && !res.error ? landingPath(next, role) : loginHref);
    router.refresh();
  }

  const fieldProps = (field: Field) => ({
    id: idOf(field),
    name: field,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby":
      [field === "password" && idOf("password-hint"), errors[field] && idOf(`${field}-error`)]
        .filter(Boolean)
        .join(" ") || undefined,
  });
  const fieldError = (field: Field) =>
    errors[field] && (
      <p id={idOf(`${field}-error`)} className={kit.fieldError}>
        {errors[field]}
      </p>
    );

  return (
    <form onSubmit={onSubmit} className={kit.form}>
      {errors.form && (
        <p role="alert" className={kit.alert}>
          {errors.form}
        </p>
      )}
      <div className={kit.field}>
        <label htmlFor={idOf("name")} className={kit.label}>
          Name
        </label>
        <input
          {...fieldProps("name")}
          className={kit.input}
          autoComplete="name"
          required
          maxLength={100}
        />
        {fieldError("name")}
      </div>
      <div className={kit.field}>
        <label htmlFor={idOf("email")} className={kit.label}>
          Email
        </label>
        <input
          {...fieldProps("email")}
          className={kit.input}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@example.com"
        />
        {fieldError("email")}
      </div>
      <div className={kit.field}>
        <label htmlFor={idOf("password")} className={kit.label}>
          Password
        </label>
        <PasswordInput
          {...fieldProps("password")}
          autoComplete="new-password"
          required
          minLength={8}
        />
        <p id={idOf("password-hint")} className={kit.hint}>
          At least 8 characters.
        </p>
        {fieldError("password")}
      </div>
      <label className={styles.organizer}>
        <input type="checkbox" name="organizer" className={styles.box} />
        <span>
          <span className={styles.organizerTitle}>I organize concerts</span>
          <span className={styles.organizerText}>
            List your shows and manage their tickets from a dashboard.
          </span>
        </span>
      </label>
      <button type="submit" disabled={pending} className={kit.primary}>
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
