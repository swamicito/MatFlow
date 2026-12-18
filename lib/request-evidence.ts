import "server-only";
import { headers } from "next/headers";

/**
 * Captures e-signature audit evidence from the incoming request.
 * On Vercel, x-forwarded-for's first hop is the client IP. These values
 * are stored on signed waiver rows and embedded in the generated PDF so
 * the gym has a defensible audit trail (ESIGN/UETA-style evidence).
 */
export async function getRequestEvidence(): Promise<{
  ip: string | null;
  userAgent: string | null;
}> {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    const ip =
      forwarded?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      null;
    const userAgent = h.get("user-agent") || null;
    return { ip: ip?.slice(0, 64) ?? null, userAgent: userAgent?.slice(0, 512) ?? null };
  } catch {
    return { ip: null, userAgent: null };
  }
}
