import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Explicitly permit /embed/* pages to be iframed from any origin.
        // Content-Security-Policy frame-ancestors is the modern standard;
        // it supersedes X-Frame-Options in all current browsers.
        source: "/embed/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // Source-map upload is skipped automatically when SENTRY_AUTH_TOKEN is
  // unset — the wrapper is inert until the Sentry project exists.
  silent: true,
  // Don't bundle the Sentry tunnel route; gym scale doesn't need adblock bypass.
  tunnelRoute: undefined,
  // Tree-shake logger statements in production client bundles.
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
});
