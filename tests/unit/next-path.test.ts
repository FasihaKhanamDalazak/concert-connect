import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/next-path";

describe("safeNextPath", () => {
  it.each(["/", "/concerts/abc", "/my-tickets?tab=past"])("keeps the same-site path %s", (p) => {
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
