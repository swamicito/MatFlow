/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, sendSms } from "@/lib/messaging";
import { RULE_BY_KEY } from "@/lib/automation-defaults";
import { renderTemplate } from "@/lib/templates";

export const dynamic = "force-dynamic";

/**
 * Daily re-engagement detector.
 *
 * Finds active students whose most recent check-in is LAPSE_DAYS or more in
 * the past and fires the re_engagement automation rule (email + SMS per the
 * gym's channel configuration).
 *
 * Episode-aware idempotency: a student who lapses, returns, and lapses again
 * can be re-engaged in each episode — but never twice within one episode.
 * Tracked via automation_triggers.lapse_start (the date the current lapse
 * episode began = last check-in + LAPSE_DAYS).
 */

const LAPSE_DAYS = 14;
const RULE_KEY = "re_engagement" as const;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient() as any;
  const lapseCutoff = new Date(Date.now() - LAPSE_DAYS * 86_400_000).toISOString();

  // Latest check-in per student: pull recent attendance and reduce.
  // (At gym scale this is fine — attendance rows are small.)
  const { data: attendance, error: attErr } = await admin
    .from("attendance")
    .select("student_id, checked_in_at")
    .order("checked_in_at", { ascending: false })
    .limit(20000);
  if (attErr) return NextResponse.json({ ok: false, error: attErr.message }, { status: 500 });

  const latestByStudent = new Map<string, string>();
  for (const a of attendance ?? []) {
    if (!latestByStudent.has(a.student_id)) {
      latestByStudent.set(a.student_id, a.checked_in_at as string);
    }
  }

  const lapsedIds = [...latestByStudent.entries()]
    .filter(([, ts]) => ts < lapseCutoff)
    .map(([id]) => id);

  if (lapsedIds.length === 0) return NextResponse.json({ ok: true, fired: 0 });

  const [{ data: students }, { data: existingTriggers }, { data: ruleRows }, { data: gyms }] = await Promise.all([
    admin.from("students").select("id, full_name, email, phone, gym_id, status").in("id", lapsedIds).eq("status", "active"),
    admin.from("automation_triggers").select("student_id, lapse_start").eq("trigger_type", RULE_KEY).in("student_id", lapsedIds),
    admin.from("automation_rules").select("gym_id, enabled, channel_email, channel_sms, email_subject, email_body, sms_body").eq("rule_key", RULE_KEY),
    admin.from("gyms").select("id, name"),
  ]);

  const gymById = new Map<string, any>((gyms ?? []).map((g: any) => [g.id, g]));
  const ruleByGym = new Map<string, any>((ruleRows ?? []).map((r: any) => [r.gym_id, r]));
  const triggerByStudent = new Map<string, any>((existingTriggers ?? []).map((t: any) => [t.student_id, t]));

  const def = RULE_BY_KEY[RULE_KEY];
  let fired = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const student of students ?? []) {
    try {
      const gym = gymById.get(student.gym_id);
      if (!gym) { skipped += 1; continue; }

      const lastCheckin = latestByStudent.get(student.id)!;
      const lapseStart = isoDate(new Date(new Date(lastCheckin).getTime() + LAPSE_DAYS * 86_400_000));

      // Episode dedupe: skip if we already fired for THIS lapse episode.
      const prior = triggerByStudent.get(student.id);
      if (prior && prior.lapse_start === lapseStart) { skipped += 1; continue; }

      const rule = ruleByGym.get(student.gym_id);
      const enabled = rule?.enabled ?? def.default_enabled;
      if (!enabled) { skipped += 1; continue; }

      const daysSince = Math.floor((Date.now() - new Date(lastCheckin).getTime()) / 86_400_000);
      const firstName = (student.full_name ?? "there").split(" ")[0];
      const vars: Record<string, string> = {
        gym_name: gym.name,
        student_name: student.full_name ?? "",
        first_name: firstName,
        days_since: String(daysSince),
        offer: "",
      };

      const channelEmail = rule?.channel_email ?? def.default_channel_email;
      const channelSms = rule?.channel_sms ?? def.default_channel_sms;
      const logs: any[] = [];
      let sent = false;

      if (channelEmail && student.email) {
        const subject = renderTemplate(rule?.email_subject ?? def.default_email_subject, vars);
        const body = renderTemplate(rule?.email_body ?? def.default_email_body, vars);
        const r = await sendEmail({ to: student.email, fromName: gym.name, subject, body });
        sent = sent || r.ok;
        logs.push({
          gym_id: student.gym_id, rule_key: RULE_KEY, channel: "email",
          status: r.ok ? r.status : "failed", recipient_id: student.id, recipient_kind: "student",
          to_address: student.email, subject, body,
          provider_id: r.ok ? (r as any).providerId ?? null : null,
          error: r.ok ? null : (r as any).error ?? "send failed",
        });
      }

      if (channelSms && student.phone) {
        const body = renderTemplate(rule?.sms_body ?? def.default_sms_body, vars);
        const r = await sendSms({ to: student.phone, body });
        sent = sent || r.ok;
        logs.push({
          gym_id: student.gym_id, rule_key: RULE_KEY, channel: "sms",
          status: r.ok ? r.status : "failed", recipient_id: student.id, recipient_kind: "student",
          to_address: student.phone, subject: null, body,
          provider_id: r.ok ? (r as any).providerId ?? null : null,
          error: r.ok ? null : (r as any).error ?? "send failed",
        });
      }

      if (logs.length > 0) await admin.from("communications").insert(logs);

      // Record/refresh the episode so we never fire twice within it — even if
      // the member had no contact channel (no point retrying daily forever).
      await admin.from("automation_triggers").upsert(
        {
          gym_id: student.gym_id,
          student_id: student.id,
          trigger_type: RULE_KEY,
          sent,
          lapse_start: lapseStart,
          triggered_at: new Date().toISOString(),
        },
        { onConflict: "student_id,trigger_type" },
      );
      if (sent) fired += 1;
    } catch (e) {
      errors.push(`${student.id}: ${e instanceof Error ? e.message : "unknown"}`);
    }
  }

  return NextResponse.json({ ok: true, fired, skipped, errors });
}
