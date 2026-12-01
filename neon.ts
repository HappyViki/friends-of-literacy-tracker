import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  auth: true,
  // Book categorization (src/books). Needs AI Gateway credits; without them the calls fail
  // and keyword rules are used.
  aiGateway: true,
  functions: {
    api: {
      name: "Friends of Literacy API",
      source: "./src/api/index.ts",
      env: {
        // Comma-separated browser origins allowed to call the API (CORS).
        ALLOWED_ORIGINS: {
          value: process.env.ALLOWED_ORIGINS ?? "http://localhost:5173,http://localhost:4173",
          required: false,
        },
        // Optional: comma-separated AI Gateway model IDs for the book categorizer
        // (default "gpt-6-luna,claude-haiku-5-5,gpt-5-nano").
        GATEWAY_MODELS: { value: process.env.GATEWAY_MODELS, required: false },
        // Time zone for days and months in reports and the data export (an evening visit stays on its own
        // day). Friends of Literacy is in Knoxville, TN.
        ORG_TIMEZONE: { value: process.env.ORG_TIMEZONE ?? "America/New_York", required: false },
        // Ask the returning-visitors survey again once a family's last survey is this many days old.
        RETURNING_SURVEY_EVERY_DAYS: { value: process.env.RETURNING_SURVEY_EVERY_DAYS ?? "90", required: false },
        // Optional: Google Books key; without one Google rate-limits and Open Library answers.
        GOOGLE_BOOKS_API_KEY: { value: process.env.GOOGLE_BOOKS_API_KEY, required: false },
      },
    },
  },
  branch: (branch) => {
    if (branch.isDefault) return {};
    // New non-default branches auto-expire. Create one with `neon checkout <name> --create`.
    if (!branch.exists) return { ttl: "7d" };
    return {};
  },
});
