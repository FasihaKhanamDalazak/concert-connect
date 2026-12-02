import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { notFound } from "@/server/errors";
import { json, parseBody, route } from "@/server/http";

const Body = z.object({ qty: z.number().int().positive() });
const post = (body: string) => new Request("http://test.local", { method: "POST", body });
const handler = route(async (req: Request) => json(await parseBody(req, Body), 201));

describe("route + parseBody", () => {
  it("passes a valid body through", async () => {
    const res = await handler(post('{"qty":2}'));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ qty: 2 });
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await handler(post("{nope"));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("BAD_REQUEST");
  });

  it("returns 422 with field details for invalid input", async () => {
    const res = await handler(post('{"qty":0}'));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fieldErrors.qty).toBeDefined();
  });

  it("maps a thrown AppError to its status", async () => {
    const res = await route(async () => {
      throw notFound();
    })();
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("NOT_FOUND");
  });

  it("hides unexpected errors behind a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await route(async () => {
      throw new Error("secret db password");
    })();
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
  });
});
