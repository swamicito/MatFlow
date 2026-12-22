"use server";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { revalidatePath } from "next/cache";
import { fireLeadWelcome } from "@/lib/automation/fire-lead-welcome";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentGymId } from "@/lib/auth/current-gym";
import { requirePermission } from "@/lib/auth/current-role";
import { sendEmail } from "@/lib/messaging";
import type { LeadStatus } from "@/lib/supabase/types";
import { LEAD_STATUSES } from "@/lib/leads";
import type { LeadAttributionData } from "@/lib/utm-server";

export type CreateLeadInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  notes?: string | null;
} & LeadAttributionData;

export type ActionResult = { ok: true } | { ok: false; error: string };

export type LeadEmailSummary = {
  sent: number;
  skipped: number;
  failed: number;
  failures: Array<{ leadId: string; name: string; error: string }>;
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

function renderTemplate(
  template: string,
  leadName: string,
  gymName: string,
): string {
  return template
    .replaceAll("{{first_name}}", firstName(leadName))
    .replaceAll("{first_name}", firstName(leadName))
    .replaceAll("{{gym_name}}", gymName)
    .replaceAll("{gym_name}", gymName);
}

async function getLeadSenderContext(gymId: string) {
  const supabase = createAdminClient() as any;
  const { data: gym } = await supabase
    .from("gyms")
    .select("name, contact_email, owner_user_id")
    .eq("id", gymId)
    .maybeSingle();

  const gymName = (gym?.name as string | undefined) ?? "Your gym";
  let ownerId = (gym?.owner_user_id as string | null | undefined) ?? null;

  if (!ownerId) {
    const { data: ownerMembership } = await supabase
      .from("user_gyms")
      .select("user_id")
      .eq("gym_id", gymId)
      .eq("role", "owner")
      .limit(1)
      .maybeSingle();
    ownerId = (ownerMembership?.user_id as string | undefined) ?? null;
  }

  let ownerName: string | null = null;
  let ownerEmail: string | null = null;

  if (ownerId) {
    const [{ data: profile }, authResult] = await Promise.all([
      supabase
        .from("profiles")
        .select("full_name")
        .eq("id", ownerId)
        .maybeSingle(),
      supabase.auth.admin.getUserById(ownerId).catch(() => ({ data: { user: null } })),
    ]);
    ownerName = (profile?.full_name as string | null | undefined) ?? null;
    ownerEmail = authResult.data?.user?.email ?? null;
  }

  const ownerFirstName = ownerName?.trim().split(/\s+/)[0] || null;
  return {
    gymName,
    fromName: ownerFirstName ? `${ownerFirstName} at ${gymName}` : gymName,
    replyTo: (gym?.contact_email as string | null | undefined) || ownerEmail,
  };
}

/**
 * Creates a new lead for the authenticated user's gym.
 * Relies on RLS: `gym_id` is set from the profile of the requesting user.
 */
export async function createLead(input: CreateLeadInput): Promise<ActionResult> {
  if (!input.name?.trim()) {
    return { ok: false, error: "Name is required." };
  }

  const supabase = createAdminClient() as any;
  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym. Complete onboarding first." };

  const { data: inserted, error } = await supabase.from("leads").insert({
    gym_id: gymId,
    name: input.name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    source: input.source?.trim() || null,
    notes: input.notes?.trim() || null,
    status: "new",
    utm_source:   input.utm_source   ?? null,
    utm_medium:   input.utm_medium   ?? null,
    utm_campaign: input.utm_campaign ?? null,
    utm_term:     input.utm_term     ?? null,
    utm_content:  input.utm_content  ?? null,
    landing_page: input.landing_page ?? null,
    referrer:     input.referrer     ?? null,
    source_label: input.source_label ?? null,
  }).select("id").single();

  if (error) return { ok: false, error: error.message };

  if (inserted?.id) {
    // Awaited — see note in the webhook route; serverless freezes floating work.
    await fireLeadWelcome({
      gymId,
      lead: {
        id: inserted.id as string,
        name: input.name.trim(),
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
      },
    }).catch((e) => console.error("[leads] welcome fire error:", e));
  }

  revalidatePath("/leads");
  return { ok: true };
}

export async function updateLeadStatus(
  id: string,
  status: LeadStatus,
): Promise<ActionResult> {
  if (!LEAD_STATUSES.includes(status)) {
    return { ok: false, error: "Invalid status." };
  }

  const supabase = createAdminClient() as any;

  // ── Ownership pre-check ────────────────────────────────────────────────────
  // Without this, any caller with a lead UUID can set it to "converted" or
  // "lost" — corrupting another gym's sales pipeline without touching their
  // own data.  leads has a gym_id column so a single scoped query is enough.
  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym." };

  const { data: owned } = await supabase
    .from("leads")
    .select("id")
    .eq("id", id)
    .eq("gym_id", gymId)
    .maybeSingle();

  if (!owned) {
    return { ok: false, error: "Lead not found or does not belong to this gym." };
  }
  // ──────────────────────────────────────────────────────────────────────────

  const { error } = await supabase
    .from("leads")
    .update({ status })
    .eq("id", id)
    .eq("gym_id", gymId);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/leads");
  return { ok: true };
}

export async function sendLeadEmails(input: {
  leadIds: string[];
  subject: string;
  body: string;
}): Promise<
  | { ok: true; data: LeadEmailSummary }
  | { ok: false; error: string }
> {
  const permission = await requirePermission("edit_leads");
  if (!permission.ok) return { ok: false, error: permission.error };

  const subject = input.subject.trim();
  const body = input.body.trim();
  const leadIds = [...new Set(input.leadIds.filter(Boolean))];

  if (!subject) return { ok: false, error: "Subject is required." };
  if (!body) return { ok: false, error: "Email body is required." };
  if (leadIds.length === 0) return { ok: false, error: "Select at least one lead." };

  const gymId = await getCurrentGymId();
  if (!gymId) return { ok: false, error: "No active gym." };

  const supabase = createAdminClient() as any;
  const [{ data: leads, error }, sender] = await Promise.all([
    supabase
      .from("leads")
      .select("id, name, email")
      .eq("gym_id", gymId)
      .in("id", leadIds),
    getLeadSenderContext(gymId),
  ]);

  if (error) return { ok: false, error: error.message };

  const foundIds = new Set((leads ?? []).map((lead: { id: string }) => lead.id));
  if (foundIds.size !== leadIds.length) {
    return {
      ok: false,
      error: "One or more selected leads are not in this gym. Refresh and try again.",
    };
  }

  const summary: LeadEmailSummary = {
    sent: 0,
    skipped: 0,
    failed: 0,
    failures: [],
  };

  for (const lead of leads ?? []) {
    const to = typeof lead.email === "string" ? lead.email.trim() : "";
    if (!to) {
      summary.skipped += 1;
      continue;
    }

    const result = await sendEmail({
      to,
      subject: renderTemplate(subject, lead.name, sender.gymName),
      body: renderTemplate(body, lead.name, sender.gymName),
      fromName: sender.fromName,
      replyTo: sender.replyTo ?? undefined,
    });

    if (result.ok) {
      summary.sent += 1;
    } else {
      summary.failed += 1;
      summary.failures.push({
        leadId: lead.id,
        name: lead.name,
        error: result.error,
      });
    }
  }

  revalidatePath("/leads");
  return { ok: true, data: summary };
}
