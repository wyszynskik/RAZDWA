import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["docs/**", ".e2e-docs/**", "dist-demo/**", "node_modules/**", "scripts/**"] },
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    extends: tseslint.configs.recommended,
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  }
);
