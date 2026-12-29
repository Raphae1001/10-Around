import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      // Native platform projects (Java/Kotlin/Swift/Obj-C + vendored deps)
      // and build output — never TS/TSX source, just costly to traverse.
      "android",
      "ios",
      "dist-mobile",
      ".vercel",
      ".tanstack",
      // Local tooling folders (may hold extra git worktrees).
      ".claude",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true, allowExportNames: ["btn", "buttonVariants"] },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": "error",
      // `catch {}` is used deliberately throughout (localStorage unavailable
      // in private browsing, best-effort query cancellation, etc.) — allow
      // it without requiring a comment in every block.
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    // Google Analytics' and Microsoft Clarity's official bootstrap snippets
    // use `arguments` verbatim — not a style choice we can rewrite without
    // diverging from the vendor snippet.
    files: ["src/lib/analytics.ts"],
    rules: {
      "prefer-rest-params": "off",
    },
  },
  eslintPluginPrettier,
);
