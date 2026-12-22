import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Slices must stay independent: only Member 6's /triage joins them.
const forbid = (...slices) => ({
  "no-restricted-imports": [
    "error",
    {
      patterns: slices.map((slice) => ({
        group: [`@/features/${slice}`, `@/features/${slice}/*`, `**/features/${slice}/**`],
        message: `Slices never import each other (${slice}). Integration belongs in /triage.`,
      })),
    },
  ],
});

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "public/sw.js"] },
  ...nextVitals,
  ...nextTs,
  { files: ["src/features/voice/**", "src/app/voice/**"], rules: forbid("rights", "safety") },
  { files: ["src/features/rights/**", "src/app/rights/**"], rules: forbid("voice", "safety") },
  { files: ["src/features/safety/**", "src/app/safety/**", "src/app/emergency/**", "src/app/offline/**"], rules: forbid("voice", "rights") },
];
export default config;
