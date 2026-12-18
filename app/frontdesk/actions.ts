/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentGymId } from "@/lib/auth/current-gym";
import { CLASS_TYPES, DEFAULT_CLASS, type ClassType } from "@/lib/checkin";
import { deductClassCredit } from "@/app/(dashboard)/settings/sell/actions";
import { updateStreakOnCheckin, awardPoints } from "@/lib/gamification/passport";
import { checkAndAwardBadges } from "@/lib/gamification/badges";
import { updateClassCountProgress, evaluateAndCompleteChallenges } from "@/lib/gamification/challenges";
import { PointReason } from "@/lib/gamification/types";
import type { UtmParams } from "@/lib/utm";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string };

function todayIsoDate(): string {
  const now = new Date();
  // Day resets at 6 AM UTC (≈ 2 AM Eastern / midnight Pacific).
  // If it's before 6 AM UTC the logical "gym day" is still yesterday.
  if (now.getUTCHours() < 6) {
    now.setUTCDate(now.getUTCDate() - 1);
  }
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeClass(input: string | null | undefined): ClassType {
  if (input && (CLASS_TYPES as readonly string[]).includes(input)) {
    return input as ClassType;
  }
  return DEFAULT_CLASS;
}

// ───────────────────────── Check In ─────────────────────────

export async function checkInStudent(
  studentId: string,
  classType: string,
): Promise<ActionResult<{ attendance_id: string; student_name: string }>> {
  if (!studentId) return { ok: false, error: "Student id required." };
  const cls = normalizeClass(classType);

  const supabase = createAdminClient() as any;

  // ── Ownership check baked into the student fetch ───────────────────────────
  // attendance has no gym_id column.  Enforcing gym ownership here — before
  // the insert — is the only available guard.  Previously this fetch had no
  // gym filter, so any student UUID from any gym could be checked in,
  // polluting another gym's attendance records and credit counts.
  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym." };

  const { data: student, error: studentErr } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("id", studentId)
    .eq("gym_id", gymId)
    .maybeSingle();
  if (studentErr) return { ok: false, error: studentErr.message };
  if (!student) return { ok: false, error: "Student not found." };
  // ──────────────────────────────────────────────────────────────────────────

  // ── Waiver enforcement (server-side backstop) ────────────────────────────
  // When the gym has enabled, required waiver templates, EVERY one of them
  // must be signed before this student can be checked in. The front-desk UI
  // routes unsigned students into the signing flow first — this guard is the
  // backstop so enforcement never depends on client behavior.
  const { data: requiredRows } = await supabase
    .from("waiver_templates")
    .select("id, name, body")
    .eq("gym_id", gymId)
    .eq("enabled", true)
    .eq("required", true);

  const enforcedTemplates = (requiredRows ?? []).filter(
    (t: any) => Boolean(t.body?.trim()),
  );

  if (enforcedTemplates.length > 0) {
    const { data: signedRows } = await supabase
      .from("waivers")
      .select("waiver_template_id, waiver_type")
      .eq("student_id", student.id);

    const signedIds = new Set(
      (signedRows ?? []).map((w: any) => w.waiver_template_id).filter(Boolean),
    );
    const signedNames = new Set(
      (signedRows ?? []).map((w: any) =>
        String(w.waiver_type ?? "").trim().toLowerCase(),
      ),
    );
    const unsignedCount = enforcedTemplates.filter(
      (t: any) =>
        !signedIds.has(t.id) &&
        !signedNames.has(String(t.name ?? "").trim().toLowerCase()),
    ).length;

    if (unsignedCount > 0) {
      return {
        ok: false,
        error: `WAIVER_REQUIRED:${student.full_name} must sign the required waiver${
          unsignedCount > 1 ? "s" : ""
        } before checking in.`,
      };
    }
  }
  // ──────────────────────────────────────────────────────────────────────────

  const { data: row, error } = await supabase
    .from("attendance")
    .insert({
      student_id: student.id,
      class_date: todayIsoDate(),
      class_type: cls,
    })
    .select("id")
    .single();

  if (error || !row) {
    return { ok: false, error: error?.message ?? "Insert failed." };
  }

  await deductClassCredit(student.id).catch(() => {/* safe to ignore */});

  // ── Gamification: streak → points → badge check ───────────────────────────
  // Look up the student's auth user ID (only present if they have a portal
  // account). Wrapped in try/catch so any gamification failure is non-breaking
  // — the check-in record is already committed at this point.
  try {
    const { data: authMapping } = await supabase
      .from("student_auth")
      .select("auth_user_id")
      .eq("student_id", student.id)
      .maybeSingle();

    if (authMapping?.auth_user_id) {
      const uid = authMapping.auth_user_id as string;
      await updateStreakOnCheckin(uid, gymId);
      await awardPoints(uid, gymId, 25, PointReason.CLASS_CHECKIN);
      await checkAndAwardBadges(uid, gymId, student.id);
      // Challenge progress: increment class_count counters, then evaluate all
      // types (streak + points_earned are derived from passport at eval time).
      await updateClassCountProgress(uid, gymId);
      await evaluateAndCompleteChallenges(uid, gymId);
    }
  } catch {
    // Gamification errors are non-fatal — check-in already succeeded.
  }
  // ─────────────────────────────────────────────────────────────────────────

  revalidatePath("/frontdesk");
  return {
    ok: true,
    data: { attendance_id: row.id, student_name: student.full_name },
  };
}

// ───────────────────────── Append Student Note ─────────────────────────

export async function appendStudentNote(
  studentId: string,
  note: string,
): Promise<ActionResult> {
  if (!studentId) return { ok: false, error: "Student id required." };
  const supabase = createAdminClient() as any;
  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym." };

  const { data: student } = await supabase
    .from("students")
    .select("id, notes")
    .eq("id", studentId)
    .eq("gym_id", gymId)
    .maybeSingle();
  if (!student) return { ok: false, error: "Student not found." };

  const existing = (student.notes ?? "").trim();
  const updated = existing ? `${existing}\n${note}` : note;

  const { error } = await supabase
    .from("students")
    .update({ notes: updated })
    .eq("id", studentId);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/students");
  return { ok: true };
}

// ───────────────────────── Walk-in (create + check-in) ─────────────────────────

export async function walkInCheckIn(
  name: string,
  phone: string,
  classType: string,
  source: string = "front_desk",
  utm: UtmParams = {},
): Promise<ActionResult<{ student_id: string; student_name: string }>> {
  if (!name?.trim()) return { ok: false, error: "Name is required." };
  const cls = normalizeClass(classType);

  const supabase = createAdminClient() as any;
  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym. Complete onboarding first." };

  const { data: student, error: insertErr } = await supabase
    .from("students")
    .insert({
      gym_id: gymId,
      full_name: name.trim(),
      phone: phone.trim() || null,
      status: "trial",
      belt_rank: "white",
      notes: "Walk-in from front desk kiosk.",
      source:       source,
      utm_source:   utm.utm_source   ?? null,
      utm_medium:   utm.utm_medium   ?? null,
      utm_campaign: utm.utm_campaign ?? null,
      utm_term:     utm.utm_term     ?? null,
      utm_content:  utm.utm_content  ?? null,
    })
    .select("id, full_name")
    .single();

  if (insertErr || !student) {
    return {
      ok: false,
      error: insertErr?.message ?? "Failed to create walk-in.",
    };
  }

  await supabase.from("belt_progress").upsert(
    {
      student_id: student.id,
      current_belt: "white",
      stripes: 0,
      skills_completed: [],
      progress_percentage: 0,
    },
    { onConflict: "student_id" },
  );

  const { error: attErr } = await supabase.from("attendance").insert({
    student_id: student.id,
    class_date: todayIsoDate(),
    class_type: cls,
  });

  if (attErr) return { ok: false, error: attErr.message };

  revalidatePath("/frontdesk");
  revalidatePath("/students");
  return {
    ok: true,
    data: { student_id: student.id, student_name: student.full_name },
  };
}
