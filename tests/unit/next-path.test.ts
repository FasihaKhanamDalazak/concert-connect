import { describe, expect, it } from "vitest";
import { landingPath, safeNextPath } from "@/lib/next-path";

describe("safeNextPath", () => {
  it.each(["/", "/concerts/abc", "/my-bookings?tab=past"])("keeps the same-site path %s", (p) => {
    expect(safeNextPath(p)).toBe(p);
  });

  it.each([
    undefined,
    ["/a", "/b"],
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
  ])("falls back to / for %j", (p) => {
    expect(safeNextPath(p)).toBe("/");
  });
});

describe("landingPath", () => {
  it("sends organizers to the dashboard and fans to concerts when there is no destination", () => {
    expect(landingPath("/", "ORGANIZER")).toBe("/organizer");
    expect(landingPath("/", "USER")).toBe("/concerts");
    expect(landingPath("/", undefined)).toBe("/concerts");
  });

  it("keeps a real destination", () => {
    expect(landingPath("/concerts/abc", "ORGANIZER")).toBe("/concerts/abc");
  });
});
