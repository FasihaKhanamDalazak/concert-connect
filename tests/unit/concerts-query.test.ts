import { describe, expect, it } from "vitest";
import { concertsHref, parseConcertsQuery } from "@/lib/concerts-query";

describe("parseConcertsQuery", () => {
  it("reads city and page", () => {
    expect(parseConcertsQuery({ city: "  Leeds ", page: "3" })).toEqual({ city: "Leeds", page: 3 });
  });

  it.each([undefined, "0", "-1", "2.5", "abc", "1e3", "9999999"])("treats page %j as 1", (page) => {
    expect(parseConcertsQuery({ page }).page).toBe(1);
  });

  it("ignores repeated params and caps the city length", () => {
    expect(parseConcertsQuery({ city: ["a", "b"], page: ["2"] })).toEqual({ city: "", page: 1 });
    expect(parseConcertsQuery({ city: "x".repeat(150) }).city).toHaveLength(100);
  });
});

describe("concertsHref", () => {
  it("leaves out defaults and encodes the city", () => {
    expect(concertsHref({})).toBe("/concerts");
    expect(concertsHref({ page: 1, city: "" })).toBe("/concerts");
    expect(concertsHref({ city: "São Paulo & Co", page: 2 })).toBe(
      "/concerts?city=S%C3%A3o+Paulo+%26+Co&page=2",
    );
  });

  it("round-trips through parseConcertsQuery", () => {
    const href = concertsHref({ city: "New York", page: 4 });
    const params = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseConcertsQuery(params)).toEqual({ city: "New York", page: 4 });
  });
});
