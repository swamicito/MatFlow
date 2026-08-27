/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { createAdminClient } from "@/lib/supabase/admin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Stores an email in the public launch_interest list (not gym-scoped). */
export async function subscribeLaunchInterest(
  email: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_RE.test(trimmed) || trimmed.length > 254) {
    return { ok: false, error: "Enter a valid email address." };
  }

  const supabase = createAdminClient() as any;
  const { error } = await supabase
    .from("launch_interest")
    .upsert({ email: trimmed }, { onConflict: "email" });

  if (error) return { ok: false, error: "Couldn't save that right now — try again in a moment." };
  return { ok: true };
}
