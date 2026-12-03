// Fills a LOCAL SlotSync with demo concerts through the real API, so the UI has something to show.
// Usage: start the app (npm run dev), then: node scripts/seed-demo.mjs [baseUrl]
// Every write goes through the API, so all data passes the same validation and inventory rules.
const BASE = process.argv[2] ?? "http://localhost:3000";

const PASSWORD = "demo-password-123";

function session() {
  const jar = new Map();
  return async (method, path, { json, form, headers = {} } = {}) => {
    const res = await fetch(BASE + path, {
      method,
      redirect: "manual",
      headers: {
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(json !== undefined && { "content-type": "application/json" }),
        ...(form && { "content-type": "application/x-www-form-urlencoded" }),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : form && new URLSearchParams(form),
    });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(body)}`);
    return body;
  };
}

async function signedIn(name, email, role) {
  const call = session();
  try {
    await call("POST", "/api/auth/register", { json: { name, email, password: PASSWORD, role } });
  } catch (e) {
    if (String(e).includes("EMAIL_TAKEN")) return null;
    throw e;
  }
  const { csrfToken } = await call("GET", "/api/auth/csrf");
  const login = await call("POST", "/api/auth/callback/credentials", {
    form: { csrfToken, email, password: PASSWORD },
    headers: { "X-Auth-Return-Redirect": "1" },
  });
  if (login.url.includes("error=")) throw new Error(`Login failed for ${email}`);
  return call;
}

const at = (days, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

// [artist, title, venue, city, startsAt, capacity, tickets the demo fan books]
const shows = [
  ["The Lantern Choir", "Night Songs", "Hollow Hall", "Leeds", at(3, 20), 120, 0],
  ["Mara Okafor", "Low Tide Tour", "The Granary", "Bristol", at(9, 19, 30), 12, 6],
  ["Static Orchard", "Live in the Round", "Union Rooms", "Glasgow", at(16, 21), 4, 4],
  ["Juniper & the Late Trains", "Album launch", "Palm House", "Manchester", at(30, 19), 300, 0],
  ["Ilse Varga Quartet", "Late set", "Blue Door Club", "London", at(45, 22), 60, 0],
];

async function seed() {
  const organizer = await signedIn("Demo Organizer", "organizer@demo.local", "ORGANIZER");
  if (!organizer) {
    console.log("Demo data already exists (organizer@demo.local is registered). Nothing to do.");
    return;
  }
  const fan = await signedIn("Demo Fan", "fan@demo.local", "USER");

  for (const [artistName, title, venueName, city, startsAt, capacity, booked] of shows) {
    const { concert } = await organizer("POST", "/api/concerts", {
      json: { artistName, title, venueName, city, startsAt, capacity },
    });
    for (let left = booked; left > 0; left -= 6) {
      const { hold } = await fan("POST", `/api/concerts/${concert.id}/holds`, {
        json: { quantity: Math.min(left, 6) },
      });
      await fan("POST", `/api/holds/${hold.id}/confirm`, {
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
    }
    console.log(`${artistName}: ${capacity - booked} of ${capacity} left`);
  }
  console.log(`\nSign in as organizer@demo.local or fan@demo.local, password ${PASSWORD}`);
}

// No process.exit(): exiting while fetch sockets close can crash Node on Windows.
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error(`Refusing to seed ${BASE}: demo data is for a local app only.`);
  process.exitCode = 1;
} else {
  await seed();
}
