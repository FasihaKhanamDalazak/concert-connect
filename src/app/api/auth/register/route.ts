import { json, parseBody, route } from "@/server/http";
import { clientIp, consumeRateLimit } from "@/server/services/rate-limit";
import { registerUser, RegisterInput } from "@/server/services/users";

const REGISTER_LIMIT = 5;
const REGISTER_WINDOW_SECONDS = 15 * 60;

export const POST = route(async (req: Request) => {
  // Limit before hashing, so a flood of requests cannot burn CPU on bcrypt.
  await consumeRateLimit(`register:${clientIp(req)}`, REGISTER_LIMIT, REGISTER_WINDOW_SECONDS);
  const input = await parseBody(req, RegisterInput);
  const user = await registerUser(input);
  return json({ user }, 201);
});
