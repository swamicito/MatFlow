/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BillingOverview,
  type EnrichedMembership,
} from "@/components/billing/billing-overview";
import { isRevenueStatus, toMonthlyCents } from "@/lib/billing";
import { isStripeConfigured } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireGymId } from "@/lib/auth/current-gym";
import type { MembershipInterval } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const supabase = createAdminClient() as any;
  const gymId = await requireGymId();

  const studentIds: string[] =
    ((await supabase.from("students").select("id").eq("gym_id", gymId)).data ?? []).map((s: any) => s.id);

  const [membershipsRes, plansRes, studentsRes, plansCountRes] =
    await Promise.all([
      supabase.from("memberships").select("*").in("student_id", studentIds).order("created_at", { ascending: false }),
      supabase.from("membership_plans").select("*").eq("gym_id", gymId),
      supabase.from("students").select("id, full_name").eq("gym_id", gymId),
      supabase.from("membership_plans").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
    ]);

  const error =
    membershipsRes.error ?? plansRes.error ?? studentsRes.error ?? plansCountRes.error;

  if (error) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Billing
        </h1>
        <p className="text-sm text-red-400 border border-red-500/30 bg-red-500/10 rounded-md px-3 py-2">
          Failed to load: {error.message}
        </p>
      </div>
    );
  }

  type PlanRow = { id: string; gym_id: string; name: string; price_cents: number; interval: MembershipInterval; stripe_product_id: string | null; stripe_price_id: string | null; description: string | null; created_at: string };
  type StudentRow = { id: string; full_name: string };
  type MembershipRow = { id: string; student_id: string; plan_id: string; custom_price_cents: number | null; stripe_subscription_id: string | null; stripe_price_id: string | null; status: string; start_date: string; current_period_end: string | null; cancel_at_period_end: boolean; created_at: string };
  const planById = new Map(
    ((plansRes.data ?? []) as PlanRow[]).map((p) => [p.id, p] as const),
  );
  const studentName = new Map(
    ((studentsRes.data ?? []) as StudentRow[]).map((s) => [s.id, s.full_name] as const),
  );

  const enriched = ((membershipsRes.data ?? []) as MembershipRow[]).flatMap(
    (m) => {
      const plan = planById.get(m.plan_id);
      if (!plan) return [];
      const effective = m.custom_price_cents ?? plan.price_cents;
      return [
        {
          ...m,
          student_name: studentName.get(m.student_id) ?? "Unknown",
          plan_name: plan.name,
          plan_interval: plan.interval,
          plan_price_cents: plan.price_cents,
          effective_price_cents: effective,
        },
      ];
    },
  ) as EnrichedMembership[];

  const mrrCents = enriched
    .filter((m) => isRevenueStatus(m.status))
    .reduce(
      (acc, m) => acc + toMonthlyCents(m.effective_price_cents, m.plan_interval),
      0,
    );

  const active = enriched.filter(
    (m) => m.status === "active" || m.status === "trialing" || m.status === "paused" || m.status === "pending",
  );
  const pastDue = enriched.filter((m) => m.status === "past_due");

  const activeCount = enriched.filter((m) => m.status === "active").length;
  const trialingCount = enriched.filter((m) => m.status === "trialing").length;
  const pastDueCount = pastDue.length;

  // ── Upcoming collections ────────────────────────────────────────────────
  // One entry per membership: the next date money is expected. Manual unpaid
  // memberships whose period start has passed are already owed → "overdue".
  const todayIso = new Date().toISOString().slice(0, 10);
  type CollectionEntry = import("@/components/billing/collections-calendar").CollectionEntry;
  const collections: CollectionEntry[] = enriched.flatMap((m: any): CollectionEntry[] => {
    const amount = m.effective_price_cents;
    const base = {
      student_name: m.student_name,
      plan_name: m.plan_name,
      amount_cents: amount,
    };
    if (["cash", "zelle"].includes(m.payment_method)) {
      if (m.manual_payment_status === "paid") {
        // Paid through period end — next collection due when the next period begins.
        if (!m.manual_period_end) return [];
        if (m.manual_period_end <= todayIso) return []; // cron will roll it; nothing to show yet
        return [{
          ...base,
          date: m.manual_period_end,
          method: m.payment_method as "cash" | "zelle",
          kind: "upcoming" as const,
        }];
      }
      // Unpaid: the currently-collecting period started at manual_period_start.
      if (!m.manual_period_start) return [];
      const overdue = m.manual_period_start <= todayIso;
      return [{
        ...base,
        date: m.manual_period_start,
        method: m.payment_method as "cash" | "zelle",
        kind: overdue ? ("overdue" as const) : ("upcoming" as const),
      }];
    }
    // Stripe subscriptions: next charge at current_period_end, unless canceling.
    if (
      (m.status === "active" || m.status === "trialing") &&
      !m.cancel_at_period_end &&
      m.current_period_end
    ) {
      return [{
        ...base,
        date: m.current_period_end.slice(0, 10),
        method: "stripe" as const,
        kind: "upcoming" as const,
      }];
    }
    return [];
  });

  return (
    <BillingOverview
      mrrCents={mrrCents}
      activeCount={activeCount}
      pastDueCount={pastDueCount}
      trialingCount={trialingCount}
      plansCount={plansCountRes.count ?? 0}
      active={active}
      pastDue={pastDue}
      collections={collections}
      stripeConfigured={isStripeConfigured()}
    />
  );
}
