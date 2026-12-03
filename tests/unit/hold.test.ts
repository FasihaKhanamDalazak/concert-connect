import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmKeyFor, formatCountdown, secondsLeft } from "@/lib/hold";

describe("secondsLeft", () => {
  const expiresAt = "2026-01-01T12:10:00.000Z";
  const at = (iso: string) => Date.parse(iso);

  it("counts whole seconds, rounding up", () => {
    expect(secondsLeft(expiresAt, at("2026-01-01T12:00:00.000Z"))).toBe(600);
    expect(secondsLeft(expiresAt, at("2026-01-01T12:09:59.001Z"))).toBe(1);
  });

  it("is 0 at and after expiry", () => {
    expect(secondsLeft(expiresAt, at(expiresAt))).toBe(0);
    expect(secondsLeft(expiresAt, at("2026-01-01T13:00:00.000Z"))).toBe(0);
  });
});

describe("formatCountdown", () => {
  it.each([
    [605, "10:05"],
    [59, "0:59"],
    [0, "0:00"],
  ])("%i → %s", (s, text) => expect(formatCountdown(s)).toBe(text));
});

describe("confirmKeyFor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reuses one key per hold across calls (a reload reads it back from storage)", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    const a = confirmKeyFor("hold-a");
    expect(confirmKeyFor("hold-a")).toBe(a);
    expect(store.get("slotsync:confirm:hold-a")).toBe(a);
    expect(confirmKeyFor("hold-b")).not.toBe(a);
  });

  it("still reuses the key when storage throws (e.g. blocked storage)", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {},
    });
    const a = confirmKeyFor("hold-c");
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(confirmKeyFor("hold-c")).toBe(a);
  });
});
