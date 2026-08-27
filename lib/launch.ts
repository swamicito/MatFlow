/**
 * Single source of truth for the public launch moment.
 *
 * Override with the NEXT_PUBLIC_LAUNCH_AT env var (any Date.parse-able
 * string). Default: Friday, August 28, 2026 00:00:00 America/New_York
 * (EDT = UTC-4 in August).
 *
 * Server (middleware gate + /launch redirect) and client (countdown clock)
 * both read this same timestamp, so launch flips automatically at the
 * moment it passes — no redeploy.
 */
export const LAUNCH_AT_ISO: string =
  process.env.NEXT_PUBLIC_LAUNCH_AT ?? "2026-08-28T00:00:00-04:00";

export const LAUNCH_AT_MS: number = Date.parse(LAUNCH_AT_ISO);

/** True once the launch moment has passed. */
export function isLaunched(now: number = Date.now()): boolean {
  return now >= LAUNCH_AT_MS;
}

/** Public marketing routes that get the locked countdown before launch. */
export const LAUNCH_GATED_PATHS = ["/", "/pricing"];

export function isLaunchGatedPath(pathname: string): boolean {
  return LAUNCH_GATED_PATHS.some(
    (p) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/")),
  );
}
