/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentStudentIdentity } from "@/lib/auth/current-student";
import { waiverTypeLabel } from "@/lib/students";
import { getRequestEvidence } from "@/lib/request-evidence";
import { requireConnectedGym } from "@/lib/stripe-connect";
import { creditsForProduct, expiresAt, type ProductType } from "@/lib/shop";
import type { BeltRank } from "@/lib/supabase/types";

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export type PortalStudent = {
  id: string;
  full_name: string;
  email: string | null;
  belt_rank: BeltRank;
  status: string;
  join_date: string;
  gym_id: string;
};

export type PortalBeltProgress = {
  current_belt: BeltRank;
  stripes: number;
  progress_percentage: number;
};

export type PortalAttendanceDay = {
  date: string; // ISO date "YYYY-MM-DD"
  count: number;
};

export type PortalBadge = {
  id: string;
  badge_key: string;
  earned_at: string;
};

export type PortalGoal = {
  weekly_target: number;
};

export type PortalCredits = {
  class_credits: number;
  gift_card_balance_cents: number;
};

export type PortalPurchase = {
  id: string;
  product_name: string | null;
  amount_cents: number;
  status: string;
  credits_granted: number;
  created_at: string;
  expires_at: string | null;
};

export type PortalInstructional = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  video_url: string;
  position_seconds: number;
  completed_pct: number;
  completed: boolean;
  last_watched_at: string | null;
};

export type PortalMembership = {
  id: string;
  plan_name: string;
  payment_method: string;
  manual_payment_status: string;
  status: string;
  start_date: string;
  current_period_end: string | null;
};

export type PortalRecentCheckin = {
  id: string;
  class_date: string;
  class_type: string | null;
  checked_in_at: string;
};

export type PortalGym = {
  name: string;
  slug: string;
};

export type PortalProduct = {
  id: string;
  name: string;
  description: string | null;
  product_type: string;
  price_cents: number;
  class_credits: number;
  validity_days: number | null;
  stripe_price_id: string | null;
  image_url: string | null;
};

// ─────────────────────────────────────────────
// Main data loader — single round-trip for the dashboard
// ─────────────────────────────────────────────

export type PortalDashboardData = {
  student: PortalStudent;
  gym: PortalGym;
  beltProgress: PortalBeltProgress | null;
  attendanceDays: PortalAttendanceDay[];
  badges: PortalBadge[];
  goal: PortalGoal;
  credits: PortalCredits;
  purchases: PortalPurchase[];
  instructionals: PortalInstructional[];
  memberships: PortalMembership[];
  recentCheckins: PortalRecentCheckin[];
  stats: {
    totalClasses: number;
    currentStreak: number;
    longestStreak: number;
    thisWeekClasses: number;
  };
};

async function isCurrentPortalStudent(studentId: string): Promise<boolean> {
  const identity = await getCurrentStudentIdentity();
  return identity?.studentId === studentId;
}

async function isCurrentPortalGym(gymId: string): Promise<boolean> {
  const identity = await getCurrentStudentIdentity();
  return identity?.gymId === gymId;
}

export async function getPortalDashboard(
  studentId: string,
): Promise<PortalDashboardData | null> {
  if (!(await isCurrentPortalStudent(studentId))) return null;

  const admin = createAdminClient() as any;

  // Fetch everything in parallel
  const [
    studentRes,
    beltRes,
    attendanceRes,
    badgesRes,
    goalRes,
    creditsRes,
    purchasesRes,
    instructionalPurchasesRes,
    membershipsRes,
  ] = await Promise.all([
    admin.from("students").select("id, full_name, email, belt_rank, status, join_date, gym_id").eq("id", studentId).maybeSingle(),
    admin.from("belt_progress").select("current_belt, stripes, progress_percentage").eq("student_id", studentId).maybeSingle(),
    admin.from("attendance").select("class_date, class_type, checked_in_at, id").eq("student_id", studentId).order("checked_in_at", { ascending: false }),
    admin.from("student_badges").select("id, badge_key, earned_at").eq("student_id", studentId).order("earned_at", { ascending: false }),
    admin.from("student_goals").select("weekly_target").eq("student_id", studentId).maybeSingle(),
    admin.from("student_credits").select("class_credits, gift_card_balance_cents").eq("student_id", studentId).maybeSingle(),
    admin.from("purchases").select("id, product_id, amount_cents, status, credits_granted, created_at, expires_at").eq("student_id", studentId).order("created_at", { ascending: false }),
    admin.from("instructional_purchases").select("instructional_id, status").eq("student_id", studentId).eq("status", "paid"),
    admin.from("memberships").select("id, plan_id, payment_method, manual_payment_status, status, start_date, current_period_end").eq("student_id", studentId).order("created_at", { ascending: false }),
  ]);

  if (!studentRes.data) return null;
  const student = studentRes.data as PortalStudent;

  // Gym info
  const gymRes = await admin.from("gyms").select("name, slug").eq("id", student.gym_id).maybeSingle();

  // Build attendance heat map (last 84 days = 12 weeks)
  const eightyfourDaysAgo = new Date();
  eightyfourDaysAgo.setDate(eightyfourDaysAgo.getDate() - 84);
  const allAttendance = attendanceRes.data ?? [];
  const dayMap = new Map<string, number>();
  for (const row of allAttendance) {
    const d = row.class_date.slice(0, 10);
    dayMap.set(d, (dayMap.get(d) ?? 0) + 1);
  }
  const attendanceDays: PortalAttendanceDay[] = [];
  for (let i = 83; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    attendanceDays.push({ date: key, count: dayMap.get(key) ?? 0 });
  }

  // Stats
  const totalClasses = allAttendance.length;

  // Current streak (consecutive calendar days with ≥1 class, ending today/yesterday)
  const streakDates = new Set<string>(allAttendance.map((a: any) => a.class_date.slice(0, 10)));
  let currentStreak = 0;
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  // Start from today; if no class today, start from yesterday
  let startDate = streakDates.has(todayStr) ? today : (() => { const d = new Date(today); d.setDate(d.getDate() - 1); return d; })();
  for (let i = 0; i < 365; i++) {
    const key = startDate.toISOString().slice(0, 10);
    if (!streakDates.has(key)) break;
    currentStreak++;
    startDate = new Date(startDate);
    startDate.setDate(startDate.getDate() - 1);
  }

  // Longest streak
  const sortedDates = [...streakDates as Set<string>].sort();
  let longest = 0;
  let run = 0;
  let prevDate: Date | null = null;
  for (const ds of sortedDates) {
    const d = new Date(ds);
    if (prevDate) {
      const diff = (d.getTime() - prevDate.getTime()) / 86400000;
      if (diff === 1) { run++; } else { run = 1; }
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevDate = d;
  }

  // This week (Mon–Sun)
  const mon = new Date(today);
  mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  mon.setHours(0, 0, 0, 0);
  const thisWeekClasses = allAttendance.filter((a: any) => new Date(a.checked_in_at) >= mon).length;

  // Recent check-ins (last 20)
  const recentCheckins: PortalRecentCheckin[] = allAttendance.slice(0, 20).map((a: any) => ({
    id: a.id,
    class_date: a.class_date,
    class_type: a.class_type,
    checked_in_at: a.checked_in_at,
  }));

  // Memberships with plan names
  const planIds = [...new Set((membershipsRes.data ?? []).map((m: any) => m.plan_id))];
  const plansRes = planIds.length
    ? await admin.from("membership_plans").select("id, name").in("id", planIds)
    : { data: [] };
  const planMap = new Map((plansRes.data ?? []).map((p: any) => [p.id, p.name]));
  const memberships: PortalMembership[] = (membershipsRes.data ?? []).map((m: any) => ({
    id: m.id,
    plan_name: planMap.get(m.plan_id) ?? "Unknown plan",
    payment_method: m.payment_method ?? "card",
    manual_payment_status: m.manual_payment_status ?? "unpaid",
    status: m.status,
    start_date: m.start_date,
    current_period_end: m.current_period_end,
  }));

  // Purchases with product names
  const productIds = [...new Set((purchasesRes.data ?? []).filter((p: any) => p.product_id).map((p: any) => p.product_id!))];
  const productsRes = productIds.length
    ? await admin.from("products").select("id, name").in("id", productIds)
    : { data: [] };
  const productMap = new Map((productsRes.data ?? []).map((p: any) => [p.id, p.name]));
  const purchases: PortalPurchase[] = (purchasesRes.data ?? []).map((p: any) => ({
    id: p.id,
    product_name: p.product_id ? (productMap.get(p.product_id) ?? null) : null,
    amount_cents: p.amount_cents,
    status: p.status,
    credits_granted: p.credits_granted,
    created_at: p.created_at,
    expires_at: p.expires_at,
  }));

  // Instructionals the student owns
  const ownedIds = (instructionalPurchasesRes.data ?? []).map((ip: any) => ip.instructional_id);
  let instructionals: PortalInstructional[] = [];
  if (ownedIds.length) {
    const [instrRes, watchRes] = await Promise.all([
      admin.from("instructionals").select("id, title, description, category, duration_seconds, thumbnail_url, video_url").in("id", ownedIds),
      admin.from("watch_progress").select("instructional_id, position_seconds, completed_pct, completed, last_watched_at").eq("student_id", studentId).in("instructional_id", ownedIds),
    ]);
    const watchMap = new Map((watchRes.data ?? []).map((w: any) => [w.instructional_id, w]));
    instructionals = (instrRes.data ?? []).map((i: any) => {
      const w = watchMap.get(i.id) as any;
      return {
        id: i.id,
        title: i.title,
        description: i.description,
        category: i.category,
        duration_seconds: i.duration_seconds,
        thumbnail_url: i.thumbnail_url,
        video_url: i.video_url,
        position_seconds: w?.position_seconds ?? 0,
        completed_pct: w?.completed_pct ?? 0,
        completed: w?.completed ?? false,
        last_watched_at: w?.last_watched_at ?? null,
      };
    });
  }

  return {
    student,
    gym: gymRes.data ?? { name: "Your Gym", slug: "" },
    beltProgress: beltRes.data
      ? {
          current_belt: beltRes.data.current_belt as BeltRank,
          stripes: beltRes.data.stripes,
          progress_percentage: beltRes.data.progress_percentage,
        }
      : null,
    attendanceDays,
    badges: (badgesRes.data ?? []) as PortalBadge[],
    goal: { weekly_target: goalRes.data?.weekly_target ?? 3 },
    credits: {
      class_credits: creditsRes.data?.class_credits ?? 0,
      gift_card_balance_cents: creditsRes.data?.gift_card_balance_cents ?? 0,
    },
    purchases,
    instructionals,
    memberships,
    recentCheckins,
    stats: { totalClasses, currentStreak, longestStreak: longest, thisWeekClasses },
  };
}

// ─────────────────────────────────────────────
// Gym product catalogue (for the shop page)
// ─────────────────────────────────────────────

export async function getGymProducts(
  gymId: string,
): Promise<PortalProduct[]> {
  if (!(await isCurrentPortalGym(gymId))) return [];

  const admin = createAdminClient() as any;
  const { data } = await admin
    .from("products")
    .select("id, name, description, product_type, price_cents, class_credits, validity_days, stripe_price_id, image_url")
    .eq("gym_id", gymId)
    .eq("visible", true)
    .order("sort_order", { ascending: true });
  return (data ?? []) as PortalProduct[];
}

/**
 * Whether the student's gym can accept online payments right now.
 * Drives the "Payments not set up" state in the portal — a gym without a
 * charges-enabled Connect account must NOT present buy buttons.
 */
export async function getGymPaymentsReady(gymId: string): Promise<boolean> {
  if (!(await isCurrentPortalGym(gymId))) return false;

  const admin = createAdminClient() as any;
  const { data } = await admin
    .from("gyms")
    .select("stripe_account_id, stripe_charges_enabled")
    .eq("id", gymId)
    .maybeSingle();
  return !!(data?.stripe_account_id && data?.stripe_charges_enabled);
}

// ─────────────────────────────────────────────
// Stripe billing portal for students
// ─────────────────────────────────────────────

export async function createStudentPortalSession(
  studentId: string,
  returnUrl: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await isCurrentPortalStudent(studentId))) {
    return { ok: false, error: "Student not found." };
  }

  const admin = createAdminClient() as any;

  // Get student's stripe customer id
  const { data: student } = await admin
    .from("students")
    .select("stripe_customer_id, gym_id")
    .eq("id", studentId)
    .maybeSingle();

  if (!student?.stripe_customer_id) {
    return { ok: false, error: "No billing account linked. Ask your gym to set up your billing." };
  }

  // Get gym's Stripe account id
  const { data: gym } = await admin
    .from("gyms")
    .select("stripe_account_id")
    .eq("id", student.gym_id)
    .maybeSingle();

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecretKey) {
    return { ok: false, error: "Billing is not configured for this gym." };
  }

  try {
    const stripeAccountId = gym?.stripe_account_id;
    const body = new URLSearchParams({
      customer: student.stripe_customer_id,
      return_url: returnUrl,
    });

    const resp = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        ...(stripeAccountId ? { "Stripe-Account": stripeAccountId } : {}),
      },
      body: body.toString(),
    });

    if (!resp.ok) {
      const err = await resp.json();
      return { ok: false, error: err?.error?.message ?? "Failed to create billing session." };
    }

    const session = await resp.json();
    return { ok: true, url: session.url };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Unknown error." };
  }
}

// ─────────────────────────────────────────────
// Stripe checkout for a single product
// ─────────────────────────────────────────────

export async function createProductCheckout(
  studentId: string,
  productId: string,
  successUrl: string,
  cancelUrl: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await isCurrentPortalStudent(studentId))) {
    return { ok: false, error: "Student not found." };
  }

  const admin = createAdminClient() as any;

  const [{ data: student }, { data: product }] = await Promise.all([
    admin.from("students").select("id, full_name, email, phone, stripe_customer_id, gym_id").eq("id", studentId).maybeSingle(),
    admin.from("products").select("*").eq("id", productId).maybeSingle(),
  ]);

  if (!product) return { ok: false, error: "Product not found." };
  if (!product.visible) return { ok: false, error: "This product is not available." };
  if (product.price_cents <= 0) return { ok: false, error: "This product is free — no checkout needed." };
  if (!student?.email) return { ok: false, error: "Add an email address to your profile to check out." };

  // Charge the gym's CONNECTED account (direct charge) — never the platform.
  const gymId = product.gym_id as string;
  const conn = await requireConnectedGym(gymId);
  if (!conn.ok) {
    return {
      ok: false,
      error: "Online payments aren't set up at this gym yet — ask your coach to connect Stripe in Settings → Payments.",
    };
  }
  const { gym, stripe } = conn;
  const opts = { stripeAccount: gym.stripe_account_id };

  try {
    let customerId = student.stripe_customer_id;
    if (customerId) {
      try {
        const existing = await stripe.customers.retrieve(customerId, {}, opts);
        if ((existing as any).deleted) customerId = null;
      } catch {
        customerId = null;
      }
    }
    if (!customerId) {
      const cust = await stripe.customers.create(
        {
          name: student.full_name,
          email: student.email,
          phone: student.phone ?? undefined,
          metadata: { matflow_student_id: student.id, matflow_gym_id: gymId },
        },
        opts,
      );
      customerId = cust.id;
      await admin
        .from("students")
        .update({ stripe_customer_id: customerId })
        .eq("id", student.id);
    }

    const session = await stripe.checkout.sessions.create(
      {
        customer: customerId,
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: product.price_cents,
              product_data: {
                name: product.name,
                ...(product.image_url ? { images: [product.image_url] } : {}),
              },
            },
            quantity: 1,
          },
        ],
        success_url: `${successUrl}${successUrl.includes("?") ? "&" : "?"}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: cancelUrl,
        metadata: {
          matflow_purchase_type: "product",
          matflow_student_id: studentId,
          matflow_product_id: productId,
          matflow_gym_id: gymId,
          quantity: "1",
        },
      },
      opts,
    );

    // Pending purchase row — the webhook matches on stripe_checkout_session_id
    // and flips it to paid. Without this row the student would pay and get
    // nothing.
    const creditsGranted = creditsForProduct(
      product.product_type as ProductType,
      product.class_credits,
      1,
    );
    const expiry = expiresAt(new Date(), product.validity_days);

    await admin.from("purchases").insert({
      gym_id: gymId,
      student_id: studentId,
      product_id: productId,
      quantity: 1,
      amount_cents: product.price_cents,
      status: "pending",
      stripe_checkout_session_id: session.id,
      credits_granted: creditsGranted,
      expires_at: expiry?.toISOString() ?? null,
    });

    return { ok: true, url: session.url! };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Unknown error." };
  }
}

// ─────────────────────────────────────────────
// Stripe checkout for an instructional (video) purchase from the portal
// ─────────────────────────────────────────────

export async function createInstructionalCheckoutPortal(
  studentId: string,
  instructionalId: string,
  successUrl: string,
  cancelUrl: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!(await isCurrentPortalStudent(studentId))) {
    return { ok: false, error: "Student not found." };
  }

  const admin = createAdminClient() as any;

  const [{ data: student }, { data: inst }] = await Promise.all([
    admin.from("students").select("id, full_name, email, phone, stripe_customer_id, gym_id").eq("id", studentId).maybeSingle(),
    admin.from("instructionals").select("*").eq("id", instructionalId).maybeSingle(),
  ]);

  if (!inst) return { ok: false, error: "Video not found." };
  if (!inst.published_at) return { ok: false, error: "This video is not available." };
  if (!student) return { ok: false, error: "Student not found." };
  // Gym-scoped: the student can only buy videos from their own gym.
  if (inst.gym_id !== student.gym_id) return { ok: false, error: "Video not found." };
  if (inst.is_free || inst.price_cents <= 0) return { ok: false, error: "This video is free — just watch it." };
  if (!student.email) return { ok: false, error: "Add an email address to your profile to check out." };

  // Already owned?
  const { data: existing } = await admin
    .from("instructional_purchases")
    .select("id, status")
    .eq("student_id", studentId)
    .eq("instructional_id", instructionalId)
    .maybeSingle();
  if (existing && (existing.status === "paid" || existing.status === "free"))
    return { ok: false, error: "You already own this video." };

  const gymId = student.gym_id as string;
  const conn = await requireConnectedGym(gymId);
  if (!conn.ok) {
    return {
      ok: false,
      error: "Online payments aren't set up at this gym yet — ask your coach to connect Stripe in Settings → Payments.",
    };
  }
  const { gym, stripe } = conn;
  const opts = { stripeAccount: gym.stripe_account_id };

  try {
    let customerId = student.stripe_customer_id;
    if (customerId) {
      try {
        const ex = await stripe.customers.retrieve(customerId, {}, opts);
        if ((ex as any).deleted) customerId = null;
      } catch {
        customerId = null;
      }
    }
    if (!customerId) {
      const cust = await stripe.customers.create(
        {
          name: student.full_name,
          email: student.email,
          phone: student.phone ?? undefined,
          metadata: { matflow_student_id: student.id, matflow_gym_id: gymId },
        },
        opts,
      );
      customerId = cust.id;
      await admin
        .from("students")
        .update({ stripe_customer_id: customerId })
        .eq("id", student.id);
    }

    const session = await stripe.checkout.sessions.create(
      {
        customer: customerId,
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: inst.price_cents,
              product_data: {
                name: inst.title,
                ...(inst.thumbnail_url ? { images: [inst.thumbnail_url] } : {}),
              },
            },
            quantity: 1,
          },
        ],
        success_url: `${successUrl}${successUrl.includes("?") ? "&" : "?"}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: cancelUrl,
        metadata: {
          matflow_purchase_type: "instructional",
          matflow_student_id: studentId,
          matflow_instructional_id: instructionalId,
          matflow_gym_id: gymId,
        },
      },
      opts,
    );

    // Pending row — the webhook flips it to paid and grants access.
    await admin.from("instructional_purchases").upsert(
      {
        gym_id: gymId,
        student_id: studentId,
        instructional_id: instructionalId,
        amount_cents: inst.price_cents,
        status: "pending",
        stripe_checkout_session_id: session.id,
      },
      { onConflict: "student_id,instructional_id" },
    );

    return { ok: true, url: session.url! };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Unknown error." };
  }
}

// ─────────────────────────────────────────────
// Videos a student can BUY (published, not yet owned) — for the portal browse section
// ─────────────────────────────────────────────

export type PortalPurchasableVideo = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  price_cents: number;
  is_free: boolean;
};

export async function getPurchasableVideos(studentId: string): Promise<PortalPurchasableVideo[]> {
  if (!(await isCurrentPortalStudent(studentId))) return [];

  const admin = createAdminClient() as any;

  const { data: student } = await admin
    .from("students")
    .select("gym_id")
    .eq("id", studentId)
    .maybeSingle();
  if (!student?.gym_id) return [];

  const [instRes, ownedRes] = await Promise.all([
    admin
      .from("instructionals")
      .select("id, title, description, category, duration_seconds, thumbnail_url, price_cents, is_free")
      .eq("gym_id", student.gym_id)
      .not("published_at", "is", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false }),
    admin
      .from("instructional_purchases")
      .select("instructional_id")
      .eq("student_id", studentId)
      .in("status", ["paid", "free", "pending"]),
  ]);

  const owned = new Set((ownedRes.data ?? []).map((r: any) => r.instructional_id));
  return (instRes.data ?? []).filter((v: any) => !owned.has(v.id));
}

/** Instant (no-Stripe) access for $0 videos. */
export async function claimFreeVideo(
  studentId: string,
  instructionalId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await isCurrentPortalStudent(studentId))) {
    return { ok: false, error: "Student not found." };
  }

  const admin = createAdminClient() as any;

  const [{ data: student }, { data: inst }] = await Promise.all([
    admin.from("students").select("gym_id").eq("id", studentId).maybeSingle(),
    admin.from("instructionals").select("id, gym_id, is_free, price_cents, published_at").eq("id", instructionalId).maybeSingle(),
  ]);

  if (!student || !inst || inst.gym_id !== student.gym_id) return { ok: false, error: "Video not found." };
  if (!inst.is_free && inst.price_cents > 0) return { ok: false, error: "This video is paid." };

  const { error } = await admin.from("instructional_purchases").upsert(
    {
      gym_id: student.gym_id,
      student_id: studentId,
      instructional_id: instructionalId,
      amount_cents: 0,
      status: "free",
    },
    { onConflict: "student_id,instructional_id" },
  );

  if (error) return { ok: false, error: error.message };
  revalidatePath("/portal/videos");
  return { ok: true };
}

// ─────────────────────────────────────────────
// Waivers
// ─────────────────────────────────────────────

export type PortalWaiver = {
  id: string;
  waiver_type: string;
  signed_at: string;
  signed_by_name: string | null;
  pdf_url: string | null;
  has_pdf: boolean;
  signature_data: string | null;
  waiver_title_snapshot: string | null;
  waiver_body_snapshot: string | null;
};

export type PortalWaiverTemplate = {
  id: string;
  name: string;
  body: string | null;
  required: boolean;
  enabled: boolean;
  pdf_template_url: string | null;
  /** True when the student already has a waiver for this template. */
  signed: boolean;
};

export async function getPortalWaivers(studentId: string): Promise<{
  templates: PortalWaiverTemplate[];
  signedWaivers: PortalWaiver[];
  gymId: string | null;
}> {
  if (!(await isCurrentPortalStudent(studentId))) {
    return { templates: [], signedWaivers: [], gymId: null };
  }

  const admin = createAdminClient() as any;

  const { data: student } = await admin
    .from("students")
    .select("gym_id")
    .eq("id", studentId)
    .maybeSingle();

  const gymId: string | null = student?.gym_id ?? null;

  const { data: waiverRows } = await admin
    .from("waivers")
    .select("id, waiver_type, waiver_template_id, waiver_title_snapshot, waiver_body_snapshot, signed_at, signed_by_name, pdf_url, pdf_path, signature_data")
    .eq("student_id", studentId)
    .order("signed_at", { ascending: false });

  const signedWaivers: PortalWaiver[] = (waiverRows ?? []).map((w: any) => ({
    id: w.id,
    waiver_type: w.waiver_type,
    signed_at: w.signed_at,
    signed_by_name: w.signed_by_name ?? null,
    pdf_url: w.pdf_url ?? null,
    has_pdf: Boolean(w.pdf_path || w.pdf_url),
    signature_data: w.signature_data ?? null,
    waiver_title_snapshot: w.waiver_title_snapshot ?? null,
    waiver_body_snapshot: w.waiver_body_snapshot ?? null,
  }));

  const signedTemplateIds = new Set(
    (waiverRows ?? []).map((w: any) => w.waiver_template_id).filter(Boolean),
  );
  const signedLabels = new Set(
    signedWaivers.map((w) => waiverTypeLabel(w.waiver_type).toLowerCase()),
  );
  const signedKeys = new Set(signedWaivers.map((w) => w.waiver_type.toLowerCase()));

  const templates: PortalWaiverTemplate[] = [];
  if (gymId) {
    const { data: tmplRows } = await admin
      .from("waiver_templates")
      .select("id, name, body, required, enabled, pdf_template_url")
      .eq("gym_id", gymId)
      .eq("enabled", true)
      .order("required", { ascending: false })
      .order("created_at", { ascending: true });

    for (const t of tmplRows ?? []) {
      if (!t.body?.trim()) continue;
      const nameLow = (t.name as string).toLowerCase();
      templates.push({
        id: t.id,
        name: t.name,
        body: t.body,
        required: t.required,
        enabled: t.enabled ?? true,
        pdf_template_url: t.pdf_template_url ?? null,
        signed:
          signedTemplateIds.has(t.id) ||
          signedLabels.has(nameLow) ||
          signedKeys.has(nameLow),
      });
    }
  }

  return { templates, signedWaivers, gymId };
}

/**
 * Issues a short-lived signed URL for one of the current student's own
 * waiver PDFs. The bucket is private; access is verified per request.
 */
export async function getPortalWaiverPdfUrl(
  waiverId: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const identity = await getCurrentStudentIdentity();
  if (!identity) return { ok: false, error: "Not authenticated." };

  const admin = createAdminClient() as any;

  const { data: waiver } = await admin
    .from("waivers")
    .select("id, student_id, pdf_path")
    .eq("id", waiverId)
    .eq("student_id", identity.studentId)
    .maybeSingle();

  if (!waiver) return { ok: false, error: "Waiver not found." };

  const { data: student } = await admin
    .from("students")
    .select("gym_id")
    .eq("id", identity.studentId)
    .maybeSingle();
  if (!student?.gym_id) return { ok: false, error: "Student not found." };

  const path =
    (waiver.pdf_path as string | null) ??
    `${student.gym_id}/${identity.studentId}/${waiver.id}.pdf`;

  const { data, error } = await admin.storage
    .from("signed-waivers")
    .createSignedUrl(path, 120);

  if (error || !data?.signedUrl) {
    return { ok: false, error: "No signed PDF is stored for this waiver yet." };
  }
  return { ok: true, url: data.signedUrl as string };
}

export async function savePortalWaiver(input: {
  template_id: string;
  agreed: boolean;
  signed_by_name: string;
  signature_data?: string | null;
}): Promise<{ ok: true; waiver_id: string } | { ok: false; error: string }> {
  const identity = await getCurrentStudentIdentity();
  if (!identity) return { ok: false, error: "Not authenticated." };
  if (!input.agreed) return { ok: false, error: "Accept the waiver before signing." };
  if (!input.signed_by_name?.trim()) return { ok: false, error: "Type your legal name." };
  if (input.signature_data && !input.signature_data.startsWith("data:image/")) {
    return { ok: false, error: "Signature is invalid." };
  }
  if (input.signature_data && input.signature_data.length > 1_500_000) {
    return { ok: false, error: "Signature image too large." };
  }

  const admin = createAdminClient() as any;
  const studentId = identity.studentId;

  const { data: student } = await admin
    .from("students")
    .select("gym_id, full_name")
    .eq("id", studentId)
    .maybeSingle();
  if (!student?.gym_id) return { ok: false, error: "Student not found." };

  const { data: template } = await admin
    .from("waiver_templates")
    .select("id, name, body, enabled")
    .eq("id", input.template_id)
    .eq("gym_id", student.gym_id)
    .maybeSingle();

  if (!template?.enabled || !template.body?.trim()) {
    return { ok: false, error: "This waiver is no longer available." };
  }

  const evidence = await getRequestEvidence();

  const { data, error } = await admin
    .from("waivers")
    .insert({
      student_id: studentId,
      waiver_type: template.name,
      waiver_template_id: template.id,
      waiver_title_snapshot: template.name,
      waiver_body_snapshot: template.body,
      signature_data: input.signature_data ?? null,
      signed_by_name: input.signed_by_name.trim(),
      ip_address: evidence.ip,
      user_agent: evidence.userAgent,
      student_name_snapshot: student.full_name as string,
    })
    .select("id, signed_at")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? "Failed to save waiver." };
  }

  try {
    const gymRes = await admin
      .from("gyms")
      .select("name")
      .eq("id", student.gym_id)
      .maybeSingle();

    let pdfTemplateBytes: Uint8Array | null = null;
    if (template.id) {
      const storagePath = `${student.gym_id as string}/${template.id as string}.pdf`;
      const { data: fileBlob, error: dlErr } = await admin.storage
        .from("waiver-templates")
        .download(storagePath);
      if (!dlErr && fileBlob) {
        pdfTemplateBytes = new Uint8Array(await (fileBlob as Blob).arrayBuffer());
      }
    }

    const { generateSignedWaiverPdf } = await import("@/lib/pdf/sign-waiver");
    const pdfBytes = await generateSignedWaiverPdf({
      signatureDataUrl: input.signature_data ?? null,
      signerName: input.signed_by_name.trim() || (student.full_name as string),
      signedAt: data.signed_at as string,
      waiverType: template.name as string,
      waiverBody: template.body as string,
      gymName: (gymRes?.data?.name as string | null) ?? null,
      pdfTemplateBytes,
      evidence: {
        studentName: student.full_name as string,
        ipAddress: evidence.ip,
        userAgent: evidence.userAgent,
        waiverId: data.id as string,
      },
    });

    await admin.storage
      .createBucket("signed-waivers", { public: false })
      .catch(() => {});
    const pdfPath = `${student.gym_id as string}/${studentId}/${data.id as string}.pdf`;
    const { error: uploadErr } = await admin.storage
      .from("signed-waivers")
      .upload(pdfPath, pdfBytes, { contentType: "application/pdf", upsert: true });

    if (!uploadErr) {
      await admin
        .from("waivers")
        .update({ pdf_path: pdfPath })
        .eq("id", data.id);
    }
  } catch {
    // PDF generation is non-critical — waiver record already saved.
    // It can be regenerated later from the stored snapshots.
  }

  revalidatePath("/portal/waivers");
  return { ok: true, waiver_id: data.id as string };
}
