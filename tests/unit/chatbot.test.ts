import { describe, expect, it } from "vitest";
import { editDistance, reply } from "@/lib/chatbot/engine";
import { FALLBACK, KNOWLEDGE, SUGGESTED } from "@/lib/chatbot/knowledge";

const idFor = (q: string) => reply(q).entry?.id ?? null;

describe("chatbot engine", () => {
  it.each([
    ["What is Concert Connect?", "what-is"],
    ["how do i book tickets", "book"],
    ["I want to buy 3 tickets", "book"],
    ["purchase a ticket for a gig", "book"],
    ["where can I see my bookings", "my-tickets"],
    ["show me my tickets", "my-tickets"],
    ["how do I cancel my booking?", "cancel"],
    ["can i get a refund", "refund"],
    ["how long are tickets saved for", "timer"],
    ["what happens if the countdown runs out", "expired"],
    ["search concerts in London", "search"],
    ["filter by city", "search"],
    ["what concerts are coming up", "find-concerts"],
    ["how do I sign up", "signup"],
    ["create an account", "signup"],
    ["how to log in", "login"],
    ["forgot my password", "forgot-password"],
    ["how do i pay", "payment"],
    ["can I choose my seat", "seats"],
    ["how do I list my own concert as an organiser", "organizer"],
    ["is there a limit on tickets", "how-many"],
    ["hello", "hello"],
    ["thanks!", "thanks"],
  ])("%s -> %s", (q, id) => {
    expect(idFor(q)).toBe(id);
  });

  it.each([
    ["how do i cancle my bookng", "cancel"],
    ["refnd", "refund"],
    ["registr account", "signup"],
    ["concrts in berlin serch", "search"],
  ])("tolerates typos: %s -> %s", (q, id) => {
    expect(idFor(q)).toBe(id);
  });

  it.each(["what is the weather today", "who won the football", "asdfgh", "   ", "?!"])(
    "falls back instead of guessing: %j",
    (q) => {
      const r = reply(q);
      expect(r.entry).toBeNull();
      expect(r.text).toBe(FALLBACK);
    },
  );

  it("leans a short follow-up towards the previous topic", () => {
    const first = reply("where are my bookings");
    expect(first.entry?.id).toBe("my-tickets");
    expect(reply("how do I cancel them", first.entry).entry?.id).toBe("cancel");
  });

  it("counts a swap of neighbouring letters as one edit", () => {
    expect(editDistance("cancle", "cancel")).toBe(1);
    expect(editDistance("ticket", "ticket")).toBe(0);
  });

  it("only suggests questions that exist and answer to themselves", () => {
    for (const id of SUGGESTED) {
      const entry = KNOWLEDGE.find((e) => e.id === id);
      expect(entry, id).toBeDefined();
      expect(idFor(entry!.question)).toBe(id);
    }
  });

  it("answers every entry's own question with that entry", () => {
    const misses = KNOWLEDGE.filter((e) => idFor(e.question) !== e.id).map(
      (e) => `${e.id} <- ${idFor(e.question)}`,
    );
    expect(misses).toEqual([]);
  });

  it("only links to pages that exist", () => {
    const pages = [
      "/",
      "/concerts",
      "/my-bookings",
      "/login",
      "/register",
      "/organizer",
      "/api/docs",
    ];
    for (const e of KNOWLEDGE)
      for (const l of e.links ?? []) expect(pages, e.id).toContain(l.href.split("#")[0] || "/");
  });
});
