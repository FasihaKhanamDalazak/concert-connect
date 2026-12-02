import { handlers } from "@/auth";

// Auth.js endpoints: /api/auth/csrf, /signin, /callback/credentials, /session, /signout.
// The static /api/auth/register route takes precedence over this catch-all.
export const { GET, POST } = handlers;
