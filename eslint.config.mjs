import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  // The frontend talks to the backend only over HTTP (/api/*). It may import backend *types*
  // (erased at compile time), never backend code. `import "server-only"` in src/server is the
  // second line of defence: Next fails the build if server code reaches a client bundle.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**", "src/app/api/**", "src/auth.ts", "src/generated/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server", "@/server/*", "**/server/*", "@/auth", "@/generated/*"],
              allowTypeImports: true,
              message:
                "Frontend code calls the API (src/lib/api.ts) instead of importing backend code. Type-only imports are allowed.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    // Vendored agent skills, not app code.
    ".agents/**",
    ".claude/**",
    ".taste-skill/**",
  ]),
]);

export default eslintConfig;
