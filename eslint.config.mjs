import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.next/**",
      "**/build/**",
      "comps/**",
      "data/**",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  // Node.js build scripts
  {
    files: ["apps/web/scripts/**/*.mjs", "apps/web/scripts/**/*.js"],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  // Node.js packages
  {
    files: ["packages/**/*.ts", "packages/**/*.tsx", "packages/**/*.mts", "apps/agent/**/*.ts"],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // React/Next.js app
  {
    files: ["apps/web/**/*.ts", "apps/web/**/*.tsx"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      // Drift guard for the typography scale — see
      // docs/audits/ui-consistency-audit.md. Raw Tailwind text-*
      // size classes bypass the user's S/M/L picker. Use `typo.*`
      // helpers from `@/lib/styles` or `text-[length:var(--typo-X)]`.
      //
      // Warn (not error) so a stray addition doesn't block CI but
      // shows up in editors / PR review. Catches both ordinary
      // string literals and template-literal segments inside JSX
      // className expressions.
      "no-restricted-syntax": [
        "warn",
        {
          // Lookbehind allows `:` so variant prefixes like `hover:text-sm`,
          // `md:text-lg`, `dark:text-base`, `group-hover:text-xl` are
          // also caught. Lookahead allows `/` for line-height shorthand
          // (`text-sm/tight`, `text-sm/5`).
          selector: "Literal[value=/(?:^|[\\s:])text-(xs|sm|base|lg|xl|2xl|3xl)(?=[\\s/]|$)/]",
          message:
            "Use the typography scale (typo.* helpers from @/lib/styles or text-[length:var(--typo-X)]) instead of raw Tailwind text-* classes — see docs/audits/ui-consistency-audit.md.",
        },
        {
          selector:
            "TemplateElement[value.raw=/(?:^|[\\s:])text-(xs|sm|base|lg|xl|2xl|3xl)(?=[\\s/]|$)/]",
          message:
            "Use the typography scale (typo.* helpers from @/lib/styles or text-[length:var(--typo-X)]) instead of raw Tailwind text-* classes — see docs/audits/ui-consistency-audit.md.",
        },
      ],
    },
  },
  // Test files - relaxed rules
  {
    files: ["**/*.test.ts", "**/__tests__/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  }
);
