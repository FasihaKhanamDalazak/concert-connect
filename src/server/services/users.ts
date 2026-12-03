import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "../db/client";
import { AppError } from "../errors";

const BCRYPT_COST = 12;

export const RegisterInput = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254).toLowerCase(),
  // bcrypt ignores everything after 72 bytes, so longer passwords would silently collide.
  password: z
    .string()
    .min(8)
    .refine((p) => Buffer.byteLength(p, "utf8") <= 72, "Password must be at most 72 bytes")
    .describe("8 characters to 72 bytes (UTF-8)"),
  role: z.enum(["USER", "ORGANIZER"]).default("USER"),
});

export type RegisterInput = z.infer<typeof RegisterInput>;

// Never return passwordHash from the service.
const publicUser = { id: true, name: true, email: true, role: true, createdAt: true } as const;

export async function registerUser(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  try {
    return await getDb().user.create({
      data: { name: input.name, email: input.email, passwordHash, role: input.role },
      select: publicUser,
    });
  } catch (err) {
    // The unique index decides duplicates, so simultaneous sign-ups cannot both succeed.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    throw err;
  }
}
