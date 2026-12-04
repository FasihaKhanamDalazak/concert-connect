import { z } from "zod";
import { ERROR_CODES } from "../errors";

/**
 * Response shapes, as JSON on the wire. They feed the OpenAPI components AND are checked against
 * real responses in tests/integration/openapi.test.ts, so the docs cannot drift from the API.
 * Strict objects: an unexpected field (say, a leaked passwordHash) fails the test.
 */
export const registry = z.registry<{ id: string; description?: string }>();
function reg<T extends z.ZodType>(id: string, schema: T, description?: string): T {
  registry.add(schema, { id, description });
  return schema;
}

const id = z.uuid();
const ts = z.iso.datetime();
const count = z.int().min(0);

export const User = reg(
  "User",
  z.strictObject({
    id,
    name: z.string(),
    email: z.email(),
    role: z.enum(["USER", "ORGANIZER"]),
    createdAt: ts,
  }),
);

export const Concert = reg(
  "Concert",
  z.strictObject({
    id,
    title: z.string(),
    description: z.string().nullable(),
    artistName: z.string(),
    venueName: z.string(),
    city: z.string(),
    startsAt: ts,
    imageUrl: z.string().nullable(),
    capacity: z.int().min(1),
    availableTickets: count,
    status: z.enum(["DRAFT", "PUBLISHED", "CANCELLED"]),
    organizerId: id,
    createdAt: ts,
    updatedAt: ts,
  }),
);

export const Availability = reg(
  "Availability",
  z.strictObject({
    concertId: id,
    status: Concert.shape.status,
    capacity: z.int().min(1),
    availableTickets: count.describe(
      "Informational snapshot (database clock; overdue holds count as free). Only the hold transaction decides whether tickets can be reserved.",
    ),
    asOf: ts,
  }),
);

export const Hold = reg(
  "Hold",
  z.strictObject({
    id,
    userId: id,
    concertId: id,
    quantity: z.int().min(1),
    status: z.enum(["ACTIVE", "CONFIRMED", "CANCELLED", "EXPIRED"]),
    expiresAt: ts.describe("Database clock. The hold is released at or after this moment."),
    createdAt: ts,
  }),
);

export const Booking = reg(
  "Booking",
  z.strictObject({
    id,
    userId: id,
    concertId: id,
    holdId: id,
    quantity: z.int().min(1),
    status: z.enum(["CONFIRMED", "CANCELLED"]),
    createdAt: ts,
  }),
);

export const ConcertSummary = reg(
  "ConcertSummary",
  Concert.pick({
    id: true,
    title: true,
    artistName: true,
    venueName: true,
    city: true,
    startsAt: true,
  }),
);

export const HoldWithConcert = reg("HoldWithConcert", Hold.extend({ concert: ConcertSummary }));

export const BookingWithConcert = reg(
  "BookingWithConcert",
  Booking.extend({ concert: ConcertSummary }),
);

const Buyer = reg(
  "Buyer",
  z.strictObject({ id, name: z.string() }),
  "No email: organizers see buyers by id and name.",
);

export const OrganizerHold = reg(
  "OrganizerHold",
  z.strictObject({ id, quantity: z.int().min(1), expiresAt: ts, createdAt: ts, user: Buyer }),
);

export const OrganizerBooking = reg(
  "OrganizerBooking",
  z.strictObject({
    id,
    quantity: z.int().min(1),
    status: Booking.shape.status,
    createdAt: ts,
    user: Buyer,
  }),
);

export const ReconciliationReport = reg(
  "ReconciliationReport",
  z.strictObject({
    concertId: id,
    ok: z.boolean(),
    figures: z.strictObject({
      capacity: z.int(),
      available: z.int(),
      active: z.int().describe("Tickets in ACTIVE holds"),
      confirmed: z.int().describe("Tickets in CONFIRMED bookings"),
      ledger: z.int().describe("Sum of inventory ledger quantities"),
    }),
    discrepancies: z.array(
      z.strictObject({
        code: z.enum([
          "OVERSOLD",
          "AVAILABLE_MISMATCH",
          "LEDGER_MISMATCH",
          "HOLD_INCONSISTENT",
          "BOOKING_INCONSISTENT",
        ]),
        message: z.string(),
        id: id.optional().describe("The hold or booking at fault, for item-level codes"),
      }),
    ),
  }),
);

export const ErrorBody = reg(
  "Error",
  z.strictObject({
    error: z.strictObject({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      details: z.unknown().optional().describe("Extra context, e.g. field errors for 422"),
    }),
  }),
);

// Response envelopes, one per response body shape.
export const responses = {
  UserResponse: z.strictObject({ user: User }),
  ConcertResponse: z.strictObject({ concert: Concert }),
  ConcertListResponse: z.strictObject({
    concerts: z.array(Concert),
    page: z.int().min(1),
    pageSize: z.int().min(1),
    total: count,
  }),
  AvailabilityResponse: z.strictObject({ availability: Availability }),
  HoldResponse: z.strictObject({ hold: Hold }),
  HoldListResponse: z.strictObject({ holds: z.array(HoldWithConcert) }),
  OrganizerHoldListResponse: z.strictObject({ holds: z.array(OrganizerHold) }),
  BookingResponse: z.strictObject({ booking: Booking }),
  BookingDetailResponse: z.strictObject({ booking: BookingWithConcert }),
  BookingListResponse: z.strictObject({ bookings: z.array(BookingWithConcert) }),
  OrganizerBookingListResponse: z.strictObject({ bookings: z.array(OrganizerBooking) }),
  ReconciliationResponse: z.strictObject({ reconciliation: ReconciliationReport }),
  ReconcileAllResponse: z.strictObject({
    ok: z.boolean(),
    concertsChecked: count,
    failing: z.array(ReconciliationReport).describe("Only the concerts with discrepancies"),
  }),
  SweepResponse: z.strictObject({
    concerts: count,
    holds: count,
    tickets: count,
    rateLimitRowsDeleted: count,
  }),
  HealthResponse: z.strictObject({
    status: z.literal("ok"),
    database: z.literal("ok"),
    time: ts.describe("Database clock"),
  }),
  CsrfResponse: z.strictObject({ csrfToken: z.string() }),
  AuthRedirectResponse: z.strictObject({
    url: z
      .string()
      .describe(
        "Where Auth.js would redirect. Contains `error=CredentialsSignin` when login failed.",
      ),
  }),
} as const;
for (const [name, schema] of Object.entries(responses)) registry.add(schema, { id: name });

export type ResponseName = keyof typeof responses;
