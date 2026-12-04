"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { reply } from "@/lib/chatbot/engine";
import {
  KNOWLEDGE,
  SUGGESTED,
  WELCOME,
  type KnowledgeEntry,
  type KnowledgeLink,
} from "@/lib/chatbot/knowledge";
import styles from "./Chatbot.module.css";

type Message = {
  id: number;
  from: "bot" | "user";
  text: string;
  links?: KnowledgeLink[];
  /** Follow-up questions offered under a bot answer. */
  related?: KnowledgeEntry[];
};

const START: Message[] = [
  {
    id: 0,
    from: "bot",
    text: WELCOME,
    related: SUGGESTED.map((id) => KNOWLEDGE.find((e) => e.id === id)).filter(
      (e): e is KnowledgeEntry => e !== undefined,
    ),
  },
];

/** Floating Concert Connect assistant. Answers come from the local knowledge base only. */
export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(START);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [hint, setHint] = useState("");
  const previous = useRef<KnowledgeEntry | null>(null);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const panelId = useId();

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  // Keep the newest message in view.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  function ask(question: string) {
    const text = question.trim();
    if (!text) {
      setHint("Type a question first.");
      input.current?.focus();
      return;
    }
    if (typing) return;
    setHint("");
    setDraft("");
    setMessages((m) => [...m, { id: nextId.current++, from: "user", text }]);
    setTyping(true);
    const answer = reply(text, previous.current);
    // A short pause so the answer reads as a reply, not a flash.
    timer.current = setTimeout(
      () => {
        previous.current = answer.entry ?? previous.current;
        setMessages((m) => [
          ...m,
          {
            id: nextId.current++,
            from: "bot",
            text: answer.text,
            links: answer.entry?.links,
            related: answer.related,
          },
        ]);
        setTyping(false);
      },
      350 + Math.min(text.length * 8, 450),
    );
  }

  function reset() {
    clearTimeout(timer.current);
    previous.current = null;
    setTyping(false);
    setDraft("");
    setHint("");
    setMessages(START);
    input.current?.focus();
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(draft);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      ask(draft);
    }
  }

  const last = messages.length - 1;

  return (
    <div className={styles.root}>
      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          className={styles.panel}
          onKeyDown={(e) => e.key === "Escape" && close()}
        >
          <header className={styles.head}>
            <span className={styles.avatar} aria-hidden="true">
              <ChatIcon />
            </span>
            <div className={styles.headText}>
              <h2 id={titleId} className={styles.title}>
                Concert Connect help
              </h2>
              <p className={styles.sub}>Concerts, tickets and bookings</p>
            </div>
            <button type="button" className={styles.iconButton} onClick={reset}>
              <span className="visually-hidden">Clear the conversation</span>
              <ResetIcon />
            </button>
            <button type="button" className={styles.iconButton} onClick={close}>
              <span className="visually-hidden">Close help</span>
              <CloseIcon />
            </button>
          </header>

          <div
            ref={log}
            className={styles.log}
            role="log"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((m, i) => (
              <div key={m.id} className={styles.message} data-from={m.from}>
                <p className={styles.bubble}>
                  <span className="visually-hidden">
                    {m.from === "bot" ? "Assistant: " : "You: "}
                  </span>
                  {m.text}
                </p>
                {m.links && m.links.length > 0 && (
                  <ul className={styles.links} aria-label="Related pages">
                    {m.links.map((l) => (
                      <li key={l.href}>
                        {l.href.startsWith("/api/") ? (
                          <a href={l.href}>{l.label}</a>
                        ) : (
                          <Link href={l.href}>{l.label}</Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {/* Only the latest answer offers follow-ups, so old chips can't be re-sent. */}
                {i === last && m.related && m.related.length > 0 && (
                  <ul className={styles.chips} aria-label="Suggested questions">
                    {m.related.map((e) => (
                      <li key={e.id}>
                        <button type="button" onClick={() => ask(e.question)} disabled={typing}>
                          {e.question}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {typing && (
              <div className={styles.message} data-from="bot">
                <p className={`${styles.bubble} ${styles.typing}`}>
                  <span className="visually-hidden">Assistant is typing</span>
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                </p>
              </div>
            )}
          </div>

          <form className={styles.form} onSubmit={onSubmit} noValidate>
            <label htmlFor={`${panelId}-q`} className="visually-hidden">
              Your question
            </label>
            <textarea
              id={`${panelId}-q`}
              ref={input}
              rows={1}
              value={draft}
              maxLength={300}
              placeholder="Ask about tickets, bookings…"
              onChange={(e) => {
                setDraft(e.target.value);
                if (hint) setHint("");
              }}
              onKeyDown={onKeyDown}
              aria-invalid={hint ? true : undefined}
              aria-describedby={hint ? `${panelId}-hint` : undefined}
              className={styles.input}
            />
            <button type="submit" className={styles.send} disabled={typing}>
              <span className="visually-hidden">Send</span>
              <SendIcon />
            </button>
            {hint && (
              <p id={`${panelId}-hint`} role="alert" className={styles.hint}>
                {hint}
              </p>
            )}
          </form>
        </section>
      )}

      <button
        ref={launcher}
        type="button"
        className={styles.launcher}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="visually-hidden">{open ? "Close help" : "Open help chat"}</span>
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>
    </div>
  );
}

const svg = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function ChatIcon() {
  return (
    <svg {...svg}>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
      <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth={2.6} />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg {...svg}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg {...svg} width={19} height={19}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg {...svg} width={20} height={20}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
