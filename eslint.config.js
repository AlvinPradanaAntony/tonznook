import tsParser from "@typescript-eslint/parser";
import betterTailwindcss from "eslint-plugin-better-tailwindcss";

export default [
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { parser: tsParser },
    plugins: { "better-tailwindcss": betterTailwindcss },
    settings: {
      "better-tailwindcss": {
        entryPoint: "src/App.css",
        rootFontSize: 13,
      },
    },
    rules: {
      "better-tailwindcss/enforce-canonical-classes": [
        "error",
        { collapse: false, logical: false },
      ]
    }
  }
];
