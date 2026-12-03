import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, serverNow } from "@/lib/api";

const respond = (status: number, body: string, headers: Record<string, string> = {}) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status, headers })),
  );

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error("expected the call to fail");
};

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("returns the JSON body and sends JSON with the right headers", async () => {
    respond(201, JSON.stringify({ hold: { id: "h1" } }));
    expect(await api("/api/x", { method: "POST", json: { quantity: 2 } })).toEqual({
      hold: { id: "h1" },
    });
    const [path, init] = vi.mocked(fetch).mock.calls[0];
    expect(path).toBe("/api/x");
    expect(init).toMatchObject({ method: "POST", body: '{"quantity":2}' });
    expect(init?.headers).toMatchObject({ "content-type": "application/json" });
  });

  it("turns the API's error body into an ApiError with its code and details", async () => {
    const details = { fieldErrors: { quantity: ["Too small"] } };
    respond(
      422,
      JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "Invalid", details } }),
    );
    const err = await failure(api("/api/x"));
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid",
      details,
    });
    expect(err.retryAfter).toBeNull();
  });

  it("exposes Retry-After on 503", async () => {
    respond(503, JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Retry" } }), {
      "retry-after": "5",
    });
    expect(await failure(api("/api/x"))).toMatchObject({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      retryAfter: 5,
    });
  });

  it("handles a non-JSON error body (e.g. a proxy error page)", async () => {
    respond(502, "<html>Bad gateway</html>");
    expect(await failure(api("/api/x"))).toMatchObject({ status: 502, code: "INTERNAL_ERROR" });
  });

  it("reports a network failure as NETWORK_ERROR", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))),
    );
    expect(await failure(api("/api/x"))).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });
});

describe("serverNow", () => {
  afterEach(() => vi.useRealTimers());

  it("follows the server's clock from the Date header, even when the browser clock is wrong", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z"), toFake: ["Date"] });
    respond(200, "{}", { date: "Thu, 01 Jan 2026 12:05:00 GMT" }); // server is 5 minutes ahead
    await api("/api/x");
    expect(new Date(serverNow()).toISOString()).toBe("2026-01-01T12:05:00.000Z");

    vi.setSystemTime(new Date("2026-01-01T12:00:30Z"));
    expect(new Date(serverNow()).toISOString()).toBe("2026-01-01T12:05:30.000Z");
  });

  it("keeps the last offset when a response has no Date header", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z"), toFake: ["Date"] });
    respond(200, "{}", { date: "Thu, 01 Jan 2026 11:59:00 GMT" });
    await api("/api/x");
    respond(200, "{}");
    await api("/api/x");
    expect(new Date(serverNow()).toISOString()).toBe("2026-01-01T11:59:00.000Z");
  });
});
