"use client";

import { useState, type InputHTMLAttributes } from "react";
import kit from "./kit.module.css";
import styles from "./PasswordInput.module.css";

/** A password field with a Show/Hide button, so people can check what they typed. */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className={styles.wrap}>
      <input
        {...props}
        type={shown ? "text" : "password"}
        className={`${kit.input} ${styles.input}`}
      />
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={shown}
        aria-controls={props.id}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? "Hide" : "Show"}
        <span className="visually-hidden"> password</span>
      </button>
    </div>
  );
}
