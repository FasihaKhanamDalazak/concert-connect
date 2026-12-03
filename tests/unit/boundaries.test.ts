import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Runs the project's real ESLint config on snippets placed at frontend and backend paths.
const eslint = new ESLint();
const lint = async (filePath: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports");
};

describe("frontend/backend boundary", () => {
  it.each([
    ["src/components/Example.tsx", 'import { getDb } from "@/server/db/client";'],
    ["src/lib/example.ts", 'import { listConcerts } from "@/server/services/concerts";'],
    ["src/app/(web)/example/page.tsx", 'import { auth } from "@/auth";'],
    ["src/components/Example.tsx", 'import { PrismaClient } from "@/generated/prisma/client";'],
    ["src/components/Example.tsx", 'import { ERROR_CODES } from "../server/errors";'],
  ])("rejects backend code in %s: %s", async (file, code) => {
    expect(await lint(file, `${code}\nexport {};\n`)).toHaveLength(1);
  });

  it("allows type-only imports in the frontend", async () => {
    const code = 'import type { ErrorCode } from "@/server/errors";\nexport type X = ErrorCode;\n';
    expect(await lint("src/lib/example.ts", code)).toEqual([]);
  });

  it("does not restrict the backend itself", async () => {
    const code = 'import { getDb } from "@/server/db/client";\nexport const x = getDb;\n';
    expect(await lint("src/app/api/example/route.ts", code)).toEqual([]);
  });
});
