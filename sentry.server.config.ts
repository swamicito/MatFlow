import * as Sentry from "@sentry/nextjs";

// Inert until SENTRY_DSN is set in the environment — the SDK simply does
// nothing without a DSN, so this file is safe to ship before the Sentry
// project exists.
Sentry.init({
  dsn: process.env.SENTRY_DSN,

  // 10% of transactions in production is plenty at gym scale; 100% in dev.
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

  enabled: Boolean(process.env.SENTRY_DSN),
});
