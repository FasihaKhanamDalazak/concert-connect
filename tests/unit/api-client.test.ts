import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";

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
