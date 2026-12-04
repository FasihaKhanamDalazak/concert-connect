import { describe, expect, it } from "vitest";
import type { Concert } from "@/lib/api";
import { concertBody, concertChanges, toLocalInput } from "@/lib/concert-form";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

const filled = {
  title: "  Night Lights ",
  artistName: "The Echoes",
  venueName: "Arena One",
  city: "Lisbon",
  startsAt: "2027-03-01T20:30",
  capacity: "250",
  imageUrl: "",
  description: "   ",
};

const concert = {
  id: "00000000-0000-4000-8000-000000000000",
  title: "Night Lights",
  artistName: "The Echoes",
  venueName: "Arena One",
  city: "Lisbon",
  startsAt: new Date("2027-03-01T20:30").toISOString(),
  capacity: 250,
  imageUrl: null,
  description: null,
} as Concert;

describe("concertBody", () => {
  it("trims, turns blank optionals into null and reads the time as local", () => {
    expect(concertBody(form(filled))).toEqual({
      title: "Night Lights",
      artistName: "The Echoes",
      venueName: "Arena One",
      city: "Lisbon",
      startsAt: new Date("2027-03-01T20:30").toISOString(),
      capacity: 250,
      imageUrl: null,
      description: null,
    });
  });

  it("passes a malformed time through for the server to reject on the field", () => {
    expect(concertBody(form({ ...filled, startsAt: "" })).startsAt).toBe("");
  });

  it("round-trips through toLocalInput", () => {
    const iso = concertBody(form(filled)).startsAt;
    expect(toLocalInput(iso)).toBe("2027-03-01T20:30");
  });
});

describe("concertChanges", () => {
  it("is empty when nothing changed, including the same instant", () => {
    expect(concertChanges(concert, concertBody(form(filled)))).toEqual({});
  });

  it("treats the same instant written another way as unchanged", () => {
    const iso = new Date("2027-03-01T20:30").toISOString(); // e.g. 2027-03-01T20:30:00.000Z
    const offset = iso.replace(/\.000Z$/, "+00:00");
    expect(concertChanges({ ...concert, startsAt: offset }, concertBody(form(filled)))).toEqual({});
  });

  it("returns only the changed fields", () => {
    const body = concertBody(form({ ...filled, capacity: "300", description: "Doors at 7" }));
    expect(concertChanges(concert, body)).toEqual({ capacity: 300, description: "Doors at 7" });
  });

  it("sends null to clear an optional field", () => {
    expect(
      concertChanges({ ...concert, imageUrl: "https://x.test/a.jpg" }, concertBody(form(filled))),
    ).toEqual({
      imageUrl: null,
    });
  });
});
