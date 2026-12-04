// Documentation examples. tests/integration/openapi.test.ts validates each against its schema.
const ids = {
  user: "0b8f6a2e-4c1d-4e5f-9a3b-2c7d8e9f0a1b",
  organizer: "7c2e9d14-5b6a-4f3e-8d1c-0a9b8c7d6e5f",
  concert: "3f9a1c2b-7d4e-4b8a-9c6d-1e2f3a4b5c6d",
  hold: "9d4b2a1c-3e5f-4a7b-8c9d-0e1f2a3b4c5d",
  booking: "5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d",
};

const user = {
  id: ids.user,
  name: "Asha Rao",
  email: "asha@example.com",
  role: "USER",
  createdAt: "2026-12-01T09:00:00.000Z",
};

const concert = {
  id: ids.concert,
  title: "Midnight Strings Live",
  description: "An evening of neo-classical crossover.",
  artistName: "Midnight Strings",
  venueName: "Riverside Arena",
  city: "Lisbon",
  startsAt: "2027-03-14T20:00:00.000Z",
  imageUrl: "https://images.example.com/midnight-strings.jpg",
  capacity: 500,
  availableTickets: 312,
  status: "PUBLISHED",
  organizerId: ids.organizer,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T15:30:00.000Z",
};

const hold = {
  id: ids.hold,
  userId: ids.user,
  concertId: ids.concert,
  quantity: 2,
  status: "ACTIVE",
  expiresAt: "2026-12-03T12:10:00.000Z",
  createdAt: "2026-12-03T12:00:00.000Z",
};

const booking = {
  id: ids.booking,
  userId: ids.user,
  concertId: ids.concert,
  holdId: ids.hold,
  quantity: 2,
  status: "CONFIRMED",
  createdAt: "2026-12-03T12:03:00.000Z",
};

const concertSummary = {
  id: concert.id,
  title: concert.title,
  artistName: concert.artistName,
  venueName: concert.venueName,
  city: concert.city,
  startsAt: concert.startsAt,
};

const buyer = { id: ids.user, name: user.name };

const healthyReport = {
  concertId: ids.concert,
  ok: true,
  figures: { capacity: 500, available: 312, active: 20, confirmed: 168, ledger: -188 },
  discrepancies: [],
};

export const examples = {
  registerBody: { name: "Asha Rao", email: "asha@example.com", password: "a-long-passphrase" },
  user: { user },
  concertList: { concerts: [concert], page: 1, pageSize: 20, total: 1 },
  createConcertBody: {
    title: concert.title,
    description: concert.description,
    artistName: concert.artistName,
    venueName: concert.venueName,
    city: concert.city,
    startsAt: concert.startsAt,
    imageUrl: concert.imageUrl,
    capacity: concert.capacity,
  },
  updateConcertBody: { capacity: 600 },
  concert: { concert },
  availability: {
    availability: {
      concertId: ids.concert,
      status: "PUBLISHED",
      capacity: 500,
      availableTickets: 312,
      asOf: "2026-12-03T12:00:05.000Z",
    },
  },
  hold: { hold },
  cancelledHold: { hold: { ...hold, status: "CANCELLED" } },
  booking: { booking },
  bookingDetail: { booking: { ...booking, concert: concertSummary } },
  cancelledBookingDetail: { booking: { ...booking, status: "CANCELLED", concert: concertSummary } },
  bookingList: { bookings: [{ ...booking, concert: concertSummary }] },
  holdList: { holds: [{ ...hold, concert: concertSummary }] },
  organizerHolds: {
    holds: [
      {
        id: ids.hold,
        quantity: 2,
        expiresAt: hold.expiresAt,
        createdAt: hold.createdAt,
        user: buyer,
      },
    ],
  },
  organizerBookings: {
    bookings: [
      {
        id: ids.booking,
        quantity: 2,
        status: "CONFIRMED",
        createdAt: booking.createdAt,
        user: buyer,
      },
    ],
  },
  reconciliation: { reconciliation: healthyReport },
  reconcileAll: {
    ok: false,
    concertsChecked: 42,
    failing: [
      {
        ...healthyReport,
        ok: false,
        figures: { ...healthyReport.figures, available: 313 },
        discrepancies: [
          {
            code: "AVAILABLE_MISMATCH",
            message: "availableTickets is 313; capacity - held - booked is 312",
          },
          {
            code: "LEDGER_MISMATCH",
            message: "availableTickets is 313; capacity + ledger is 312",
          },
        ],
      },
    ],
  },
  health: { status: "ok", database: "ok", time: "2026-12-03T12:00:00.000Z" },
  sweep: { concerts: 3, holds: 7, tickets: 12, rateLimitRowsDeleted: 40 },
};
