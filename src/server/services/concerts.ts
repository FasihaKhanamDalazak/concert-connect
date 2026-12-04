import { z } from "zod";
import type { ConcertStatus, Prisma } from "@/generated/prisma/client";
import { dbNow, getDb, INVENTORY_TX_OPTIONS } from "../db/client";
import { AppError, forbidden, notFound } from "../errors";
import { cancelActiveHolds, expireOverdueHolds } from "./expiry";

export const MAX_CAPACITY = 100_000;

const future = z.iso
  .datetime({ offset: true })
  .transform((s) => new Date(s))
  .refine((d) => d.getTime() > Date.now(), "Must be in the future")
  .describe("ISO 8601 date-time with offset; must be in the future");

const fields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).nullable(),
  artistName: z.string().trim().min(1).max(200),
  venueName: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(100),
  startsAt: future,
  // An https URL, or one of the app's own pictures under /images (organizers cannot upload files).
  imageUrl: z
    .union([
      z.url({ protocol: /^https$/ }).max(2000),
      z.string().regex(/^\/images\/[\w-]+\.(?:jpe?g|png|webp)$/),
    ])
    .nullable()
    .describe(
      "An https URL, or a path to one of the app's own images such as /images/show-jazz.webp",
    ),
  capacity: z.number().int().min(1).max(MAX_CAPACITY),
};

export const CreateConcertInput = z.object({
  ...fields,
  description: fields.description.optional(),
  imageUrl: fields.imageUrl.optional(),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED"),
});

export const UpdateConcertInput = z
  .object({ ...fields, status: z.enum(["DRAFT", "PUBLISHED", "CANCELLED"]) })
  .partial()
  .refine((p) => Object.keys(p).length > 0, "Provide at least one field to update");

export const ListConcertsQuery = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

// Public shape of a concert; organizers' contact details are never included.
export const concertSelect = {
  id: true,
  title: true,
  description: true,
  artistName: true,
  venueName: true,
  city: true,
  startsAt: true,
  imageUrl: true,
  capacity: true,
  availableTickets: true,
  status: true,
  organizerId: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ConcertSelect;

// Invalid UUIDs are "not found", not a database error.
export const isUuid = (id: string) => z.uuid().safeParse(id).success;

export function createConcert(organizerId: string, input: z.output<typeof CreateConcertInput>) {
  return getDb().concert.create({
    data: { ...input, organizerId, availableTickets: input.capacity },
    select: concertSelect,
  });
}

export async function listConcerts(query: z.output<typeof ListConcertsQuery>) {
  const where: Prisma.ConcertWhereInput = {
    status: "PUBLISHED",
    startsAt: { gte: await dbNow() },
    ...(query.city && { city: { equals: query.city, mode: "insensitive" } }),
  };
  const [concerts, total] = await Promise.all([
    getDb().concert.findMany({
      where,
      select: concertSelect,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    getDb().concert.count({ where }),
  ]);
  return { concerts, page: query.page, pageSize: query.pageSize, total };
}

export const OrganizerConcertsQuery = ListConcertsQuery.pick({ page: true, pageSize: true });

/** Every concert the organizer owns, any status, past included; latest show first. */
export async function listOrganizerConcerts(
  organizerId: string,
  query: z.output<typeof OrganizerConcertsQuery>,
) {
  const where = { organizerId };
  const [concerts, total] = await Promise.all([
    getDb().concert.findMany({
      where,
      select: concertSelect,
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    getDb().concert.count({ where }),
  ]);
  return { concerts, page: query.page, pageSize: query.pageSize, total };
}

/** Drafts are visible only to their organizer; everyone else gets 404. */
export async function getConcert(id: string, viewerId: string | null) {
  if (!isUuid(id)) throw notFound("Concert not found");
  const concert = await getDb().concert.findUnique({ where: { id }, select: concertSelect });
  if (!concert || (concert.status === "DRAFT" && concert.organizerId !== viewerId)) {
    throw notFound("Concert not found");
  }
  return concert;
}

export async function getAvailability(id: string, viewerId: string | null) {
  const c = await getConcert(id, viewerId);
  // Overdue holds are free even if no request or sweep has released them yet (database clock).
  const [{ overdue, asOf }] = await getDb().$queryRaw<{ overdue: number; asOf: Date }[]>`
    SELECT COALESCE(SUM(quantity), 0)::int AS overdue, now() AS "asOf" FROM "Hold"
    WHERE "concertId" = ${c.id}::uuid AND status = 'ACTIVE' AND "expiresAt" <= now()`;
  return {
    concertId: c.id,
    status: c.status,
    capacity: c.capacity,
    availableTickets: c.availableTickets + overdue,
    asOf,
  };
}

type LockedConcert = {
  organizerId: string;
  capacity: number;
  availableTickets: number;
  status: ConcertStatus;
};

/**
 * Capacity changes move inventory, so they follow the inventory locking protocol: lock the
 * concert row, release overdue holds, then keep the reserved count (capacity - availableTickets)
 * unchanged.
 */
export async function updateConcert(
  id: string,
  organizerId: string,
  patch: z.output<typeof UpdateConcertInput>,
) {
  if (!isUuid(id)) throw notFound("Concert not found");

  return getDb().$transaction(async (tx) => {
    const [c] = await tx.$queryRaw<LockedConcert[]>`
      SELECT "organizerId", capacity, "availableTickets", status
      FROM "Concert" WHERE id = ${id}::uuid FOR UPDATE`;
    if (!c) throw notFound("Concert not found");
    if (c.organizerId !== organizerId) throw forbidden("You can only modify your own concerts");
    if (c.status === "CANCELLED") {
      throw new AppError(409, "CONCERT_CANCELLED", "A cancelled concert cannot be modified");
    }

    let available = c.availableTickets;
    if (patch.capacity !== undefined || patch.status === "CANCELLED") {
      // Overdue holds must not count as reserved, and are recorded as expired, not cancelled.
      available += (await expireOverdueHolds(tx, id)).tickets;
    }
    // Cancelling the concert gives back every active hold; confirmed bookings stay as they are.
    if (patch.status === "CANCELLED") available += (await cancelActiveHolds(tx, id)).tickets;

    let availableTickets: number | undefined;
    if (patch.capacity !== undefined) {
      const reserved = c.capacity - available;
      if (patch.capacity < reserved) {
        throw new AppError(
          409,
          "CAPACITY_BELOW_RESERVED",
          `Capacity cannot be lower than the ${reserved} tickets already held or booked`,
        );
      }
      availableTickets = patch.capacity - reserved;
    }

    return tx.concert.update({
      where: { id },
      data: { ...patch, ...(availableTickets !== undefined && { availableTickets }) },
      select: concertSelect,
    });
  }, INVENTORY_TX_OPTIONS);
}

/** Organizer-only views: 404 if the concert does not exist, 403 if it is someone else's. */
export async function requireOwnConcert(id: string, organizerId: string) {
  if (!isUuid(id)) throw notFound("Concert not found");
  const concert = await getDb().concert.findUnique({
    where: { id },
    select: { organizerId: true },
  });
  if (!concert) throw notFound("Concert not found");
  if (concert.organizerId !== organizerId) throw forbidden("You can only view your own concerts");
}

// Buyers are shown by id and name only; organizers do not need their email.
const buyer = { select: { id: true, name: true } } as const;

/**
 * Holds currently reserving tickets (database clock: overdue holds are already free).
 * shortcut: unpaged, fine for capacities in the thousands; add cursor paging for larger concerts.
 */
export async function listActiveHolds(concertId: string, organizerId: string) {
  await requireOwnConcert(concertId, organizerId);
  return getDb().hold.findMany({
    where: { concertId, status: "ACTIVE", expiresAt: { gt: await dbNow() } },
    orderBy: { expiresAt: "asc" },
    select: { id: true, quantity: true, expiresAt: true, createdAt: true, user: buyer },
  });
}

/** Every booking for the concert, confirmed and cancelled, newest first. shortcut: unpaged, as above. */
export async function listConcertBookings(concertId: string, organizerId: string) {
  await requireOwnConcert(concertId, organizerId);
  return getDb().booking.findMany({
    where: { concertId },
    orderBy: { createdAt: "desc" },
    select: { id: true, quantity: true, status: true, createdAt: true, user: buyer },
  });
}
