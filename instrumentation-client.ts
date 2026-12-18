// Lazy Sentry loading: NEXT_PUBLIC_SENTRY_DSN is inlined at build time.
// While it is unset, the bundler eliminates this entire block — visitors
// pay zero bytes for monitoring that isn't configured yet. Once the DSN
// is added (and the app redeployed), the SDK loads as a deferred chunk
// instead of inflating the first-load bundle.

type SentryModule = typeof import("@sentry/nextjs");
let sentry: SentryModule | null = null;

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  import("@sentry/nextjs").then((mod) => {
    mod.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 1.0,
      integrations: [mod.replayIntegration()],
    });
    sentry = mod;
  });
}

// Required export for navigation instrumentation. Delegates once the SDK
// has loaded; a no-op when monitoring isn't configured.
export const onRouterTransitionStart: SentryModule["captureRouterTransitionStart"] = (
  ...args
) => {
  sentry?.captureRouterTransitionStart(...args);
};
