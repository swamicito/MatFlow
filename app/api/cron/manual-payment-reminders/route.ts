/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/messaging";
import { formatMoney } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient() as any;
  const { data: memberships, error } = await admin
    .from("memberships")
    .select(
      "id, student_id, plan_id, payment_method, manual_payment_status, manual_period_start, manual_period_end, manual_reminder_period_start, custom_price_cents, status",
    )
    .eq("status", "active")
    .eq("manual_payment_status", "unpaid")
    .in("payment_method", ["cash", "zelle"]);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const pending = memberships ?? [];
  if (pending.length === 0) return NextResponse.json({ ok: true, sent: 0, skipped: 0 });

  const studentIds = [...new Set(pending.map((m: any) => m.student_id))];
  const planIds = [...new Set(pending.map((m: any) => m.plan_id))];
  const [studentsRes, plansRes] = await Promise.all([
    admin.from("students").select("id, full_name, email, gym_id").in("id", studentIds),
    admin.from("membership_plans").select("id, name, price_cents, interval").in("id", planIds),
  ]);
  const gymIds = [...new Set((studentsRes.data ?? []).map((s: any) => s.gym_id))];
  const { data: gyms } = await admin
    .from("gyms")
    .select("id, name, zelle_handle, zelle_note")
    .in("id", gymIds);

  const students = new Map<string, any>((studentsRes.data ?? []).map((s: any) => [s.id, s]));
  const plans = new Map<string, any>((plansRes.data ?? []).map((p: any) => [p.id, p]));
  const gymsById = new Map<string, any>((gyms ?? []).map((g: any) => [g.id, g]));

  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const membership of pending) {
    const student = students.get(membership.student_id);
    const plan = plans.get(membership.plan_id);
    const gym = student ? gymsById.get(student.gym_id) : null;

    let periodStart = membership.manual_period_start;
    let periodEnd = membership.manual_period_end;
    const today = new Date().toISOString().slice(0, 10);
    if (periodEnd && periodEnd <= today) {
      periodStart = periodEnd;
      const start = new Date(`${periodEnd}T00:00:00`);
      const end = new Date(start);
      if (plan?.interval === "week") end.setDate(end.getDate() + 7);
      else if (plan?.interval === "quarter") end.setMonth(end.getMonth() + 3);
      else if (plan?.interval === "year") end.setFullYear(end.getFullYear() + 1);
      else end.setMonth(end.getMonth() + 1);
      periodEnd = end.toISOString().slice(0, 10);
    }
    if (membership.manual_reminder_period_start === periodStart) {
      skipped += 1;
      continue;
    }
    if (!student?.email || !gym || (membership.payment_method === "zelle" && !gym.zelle_handle)) {
      skipped += 1;
      continue;
    }

    const amount = formatMoney(membership.custom_price_cents ?? plan?.price_cents ?? 0);
    const method = membership.payment_method === "zelle" ? "Zelle" : "Cash";
    const result = await sendEmail({
      to: student.email,
      fromName: gym.name,
      subject: `${method} payment due — ${gym.name}`,
      body: [
        `Hi ${student.full_name},`,
        ``,
        `Your ${plan?.name ?? "membership"} payment for this period is due.`,
        `Amount: ${amount}`,
        membership.payment_method === "zelle"
          ? `Zelle: ${gym.zelle_handle}${gym.zelle_note ? ` (${gym.zelle_note})` : ""}`
          : `Please pay ${gym.name} in cash.`,
        `Gym: ${gym.name}`,
      ].join("\n"),
    });

    if (!result.ok) {
      skipped += 1;
      errors.push(`${membership.id}: ${result.error}`);
      continue;
    }

    const { error: updateErr } = await admin
      .from("memberships")
      .update({
        manual_period_start: periodStart,
        manual_period_end: periodEnd,
        current_period_end: periodEnd ? `${periodEnd}T00:00:00.000Z` : null,
        manual_reminder_period_start: periodStart,
      })
      .eq("id", membership.id);
    if (updateErr) {
      skipped += 1;
      errors.push(`${membership.id}: ${updateErr.message}`);
      continue;
    }
    sent += 1;
  }

  return NextResponse.json({ ok: true, sent, skipped, errors });
}
