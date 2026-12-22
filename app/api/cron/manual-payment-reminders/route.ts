/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, sendSms } from "@/lib/messaging";
import { formatMoney } from "@/lib/billing";
import { RULE_BY_KEY } from "@/lib/automation-defaults";
import { renderTemplate } from "@/lib/templates";
import { can } from "@/lib/permissions";
import type { UserRole } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

/**
 * Daily manual-payment (cash/Zelle) reminder engine.
 *
 * Timeline per membership period [manual_period_start, manual_period_end]:
 *   - 3 days before period start  → pre-due reminder ("due in 3 days")
 *   - on/after period start       → due-day reminder, once per period
 *   - when period end passes      → period rolls forward (now collecting for
 *                                   the new period), which naturally re-arms
 *                                   the due-day branch
 *
 * Owners/staff with billing access receive a digest email on days when
 * payments newly become due ("3 members are due today").
 *
 * Channels + templates come from the manual_payment_reminder automation rule
 * (Settings → Automation); absent rows fall back to the platform defaults.
 * Every send is logged in communications.
 */

const PRE_DUE_DAYS = 3;
const RULE_KEY = "manual_payment_reminder" as const;

type Ctx = {
  gym: any;
  student: any;
  plan: any;
  membership: any;
  rule: any;
};

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addInterval(startIso: string, interval: string | undefined): string {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(start);
  if (interval === "week") end.setDate(end.getDate() + 7);
  else if (interval === "quarter") end.setMonth(end.getMonth() + 3);
  else if (interval === "year") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  return isoDate(end);
}

function daysBetween(aIso: string, bIso: string): number {
  const a = new Date(`${aIso}T00:00:00Z`).getTime();
  const b = new Date(`${bIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function prettyDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function paymentInstructions(ctx: Ctx): string {
  if (ctx.membership.payment_method === "zelle") {
    const handle = ctx.gym.zelle_handle ?? "";
    const note = ctx.gym.zelle_note ? ` (${ctx.gym.zelle_note})` : "";
    return handle ? `Zelle: ${handle}${note}` : "Please pay by Zelle.";
  }
  return `Please pay ${ctx.gym.name} in cash at the front desk.`;
}

async function sendReminder(ctx: Ctx, when: string, channelLog: any[]): Promise<{ emailSent: boolean; smsSent: boolean }> {
  const admin = createAdminClient() as any;
  const amount = formatMoney(ctx.membership.custom_price_cents ?? ctx.plan?.price_cents ?? 0);
  const firstName = (ctx.student.full_name ?? "there").split(" ")[0];
  const vars: Record<string, string> = {
    gym_name: ctx.gym.name,
    student_name: ctx.student.full_name ?? "",
    first_name: firstName,
    plan_name: ctx.plan?.name ?? "membership",
    amount,
    due_date: prettyDate(ctx.membership.manual_period_start),
    when,
    payment_instructions: paymentInstructions(ctx),
  };

  let emailSent = false;
  let smsSent = false;

  if (ctx.rule.channel_email && ctx.student.email) {
    const subject = renderTemplate(ctx.rule.email_subject ?? "", vars);
    const body = renderTemplate(ctx.rule.email_body ?? "", vars);
    const r = await sendEmail({
      to: ctx.student.email,
      fromName: ctx.gym.name,
      subject,
      body,
    });
    emailSent = r.ok;
    channelLog.push({
      gym_id: ctx.gym.id,
      rule_key: RULE_KEY,
      channel: "email",
      status: r.ok ? r.status : "failed",
      recipient_id: ctx.student.id,
      recipient_kind: "student",
      to_address: ctx.student.email,
      subject,
      body,
      provider_id: r.ok ? (r as any).providerId ?? null : null,
      error: r.ok ? null : (r as any).error ?? "send failed",
    });
  }

  if (ctx.rule.channel_sms && ctx.student.phone) {
    const body = renderTemplate(ctx.rule.sms_body ?? "", vars);
    const r = await sendSms({ to: ctx.student.phone, body });
    smsSent = r.ok;
    channelLog.push({
      gym_id: ctx.gym.id,
      rule_key: RULE_KEY,
      channel: "sms",
      status: r.ok ? r.status : "failed",
      recipient_id: ctx.student.id,
      recipient_kind: "student",
      to_address: ctx.student.phone,
      subject: null,
      body,
      provider_id: r.ok ? (r as any).providerId ?? null : null,
      error: r.ok ? null : (r as any).error ?? "send failed",
    });
  }

  if (channelLog.length > 0) {
    await admin.from("communications").insert(channelLog);
  }
  return { emailSent, smsSent };
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient() as any;
  const today = isoDate(new Date());

  const { data: memberships, error } = await admin
    .from("memberships")
    .select(
      "id, student_id, plan_id, payment_method, manual_payment_status, manual_period_start, manual_period_end, manual_reminder_period_start, manual_preminder_period_end, custom_price_cents, status",
    )
    .eq("status", "active")
    .eq("manual_payment_status", "unpaid")
    .in("payment_method", ["cash", "zelle"]);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const pending = memberships ?? [];
  if (pending.length === 0) return NextResponse.json({ ok: true, preDue: 0, due: 0, digests: 0 });

  const studentIds = [...new Set(pending.map((m: any) => m.student_id))];
  const planIds = [...new Set(pending.map((m: any) => m.plan_id))];
  const [studentsRes, plansRes] = await Promise.all([
    admin.from("students").select("id, full_name, email, phone, gym_id").in("id", studentIds),
    admin.from("membership_plans").select("id, name, price_cents, interval").in("id", planIds),
  ]);
  const gymIds = [...new Set((studentsRes.data ?? []).map((s: any) => s.gym_id))];
  const [{ data: gyms }, { data: ruleRows }] = await Promise.all([
    admin.from("gyms").select("id, name, zelle_handle, zelle_note").in("id", gymIds),
    admin.from("automation_rules").select("gym_id, enabled, channel_email, channel_sms, email_subject, email_body, sms_body").eq("rule_key", RULE_KEY).in("gym_id", gymIds),
  ]);

  const students = new Map<string, any>((studentsRes.data ?? []).map((s: any) => [s.id, s]));
  const plans = new Map<string, any>((plansRes.data ?? []).map((p: any) => [p.id, p]));
  const gymsById = new Map<string, any>((gyms ?? []).map((g: any) => [g.id, g]));
  const rulesByGym = new Map<string, any>((ruleRows ?? []).map((r: any) => [r.gym_id, r]));

  const def = RULE_BY_KEY[RULE_KEY];
  const ruleFor = (gymId: string) => {
    const row = rulesByGym.get(gymId);
    return {
      enabled: row?.enabled ?? def.default_enabled,
      channel_email: row?.channel_email ?? def.default_channel_email,
      channel_sms: row?.channel_sms ?? def.default_channel_sms,
      email_subject: row?.email_subject ?? def.default_email_subject,
      email_body: row?.email_body ?? def.default_email_body,
      sms_body: row?.sms_body ?? def.default_sms_body,
    };
  };

  let preDue = 0;
  let due = 0;
  let skipped = 0;
  const errors: string[] = [];
  // Per-gym collection of payments that newly became due today (for owner digest).
  const dueTodayByGym = new Map<string, { gym: any; items: { name: string; amount: string; method: string }[] }>();

  for (const membership of pending) {
    try {
      const student = students.get(membership.student_id);
      const plan = plans.get(membership.plan_id);
      const gym = student ? gymsById.get(student.gym_id) : null;
      if (!student || !gym) { skipped += 1; continue; }

      // ── Roll the period forward when its end has passed ──────────────────
      // This mirrors what the monthly cron used to do, now daily: the new
      // period is the one currently being collected.
      let periodStart: string | null = membership.manual_period_start;
      let periodEnd: string | null = membership.manual_period_end;
      let rolled = false;
      if (periodEnd && periodEnd <= today) {
        periodStart = periodEnd;
        periodEnd = addInterval(periodEnd, plan?.interval);
        rolled = true;
      }
      const rolledMembership = { ...membership, manual_period_start: periodStart, manual_period_end: periodEnd };
      const ctx: Ctx = { gym, student, plan, membership: rolledMembership, rule: ruleFor(gym.id) };

      if (!ctx.rule.enabled) { skipped += 1; continue; }
      if (!periodStart) { skipped += 1; continue; }

      const untilStart = daysBetween(today, periodStart); // positive when in the future
      const logs: any[] = [];
      let acted = false;

      // ── Pre-due reminder: period starts within the next PRE_DUE_DAYS ─────
      if (
        untilStart > 0 &&
        untilStart <= PRE_DUE_DAYS &&
        membership.manual_preminder_period_end !== periodEnd
      ) {
        const when = untilStart === 1 ? "tomorrow" : `in ${untilStart} days`;
        const r = await sendReminder(ctx, when, logs);
        if (r.emailSent || r.smsSent) {
          preDue += 1;
          acted = true;
          await admin
            .from("memberships")
            .update({ manual_preminder_period_end: periodEnd })
            .eq("id", membership.id);
        }
      }

      // ── Due-day reminder: period start has arrived, once per period ──────
      if (untilStart <= 0 && membership.manual_reminder_period_start !== periodStart) {
        const when = untilStart === 0 ? "today" : "now";
        const r = await sendReminder(ctx, when, logs);
        if (r.emailSent || r.smsSent) {
          due += 1;
          acted = true;
        }
        // Mark the period as reminded even if the send couldn't go out (no
        // contact channels) so we don't retry every day forever — but only
        // when the member genuinely has no way to receive it. If they have
        // email/phone and it merely failed, leave it for tomorrow's retry.
        const noChannels = !student.email && !student.phone;
        if (r.emailSent || r.smsSent || noChannels) {
          const update: Record<string, any> = {
            manual_reminder_period_start: periodStart,
          };
          if (rolled) {
            update.manual_period_start = periodStart;
            update.manual_period_end = periodEnd;
            update.current_period_end = periodEnd ? `${periodEnd}T00:00:00.000Z` : null;
          }
          await admin.from("memberships").update(update).eq("id", membership.id);
        } else if (rolled) {
          await admin
            .from("memberships")
            .update({
              manual_period_start: periodStart,
              manual_period_end: periodEnd,
              current_period_end: periodEnd ? `${periodEnd}T00:00:00.000Z` : null,
            })
            .eq("id", membership.id);
        }

        // Collect for owner digest when due date is exactly today.
        if (untilStart === 0) {
          const amount = formatMoney(membership.custom_price_cents ?? plan?.price_cents ?? 0);
          const entry = dueTodayByGym.get(gym.id) ?? { gym, items: [] };
          entry.items.push({
            name: student.full_name ?? "Unknown",
            amount,
            method: membership.payment_method === "zelle" ? "Zelle" : "Cash",
          });
          dueTodayByGym.set(gym.id, entry);
        }
      } else if (rolled && !acted) {
        // Rolled but no reminder needed (already sent) — still persist the roll.
        await admin
          .from("memberships")
          .update({
            manual_period_start: periodStart,
            manual_period_end: periodEnd,
            current_period_end: periodEnd ? `${periodEnd}T00:00:00.000Z` : null,
          })
          .eq("id", membership.id);
      }
    } catch (e) {
      errors.push(`${membership.id}: ${e instanceof Error ? e.message : "unknown"}`);
    }
  }

  // ── Owner digests: one email per gym listing payments newly due today ────
  let digests = 0;
  for (const [gymId, entry] of dueTodayByGym) {
    try {
      const { data: members } = await admin
        .from("user_gyms")
        .select("user_id, role")
        .eq("gym_id", gymId);
      const recipients = (members ?? []).filter((m: any) => can(m.role as UserRole, "view_billing"));
      if (recipients.length === 0) continue;

      const lines = entry.items.map((i) => `• ${i.name} — ${i.amount} (${i.method})`);
      const subject = `${entry.items.length} payment${entry.items.length > 1 ? "s" : ""} due today — ${entry.gym.name}`;
      const body = [
        `Hi,`,
        ``,
        `${entry.items.length} member${entry.items.length > 1 ? "s have" : " has"} a manual payment due today:`,
        ``,
        ...lines,
        ``,
        `Reminders have been sent to them automatically. You can mark payments as received in Billing.`,
        ``,
        `— MatFlow`,
      ].join("\n");

      for (const m of recipients) {
        const { data: userRes } = await admin.auth.admin.getUserById(m.user_id);
        const email = userRes?.user?.email;
        if (!email) continue;
        const r = await sendEmail({
          to: email,
          fromName: "MatFlow",
          subject,
          body,
        });
        if (r.ok) digests += 1;
      }
    } catch (e) {
      errors.push(`digest ${gymId}: ${e instanceof Error ? e.message : "unknown"}`);
    }
  }

  return NextResponse.json({ ok: true, preDue, due, digests, skipped, errors });
}
