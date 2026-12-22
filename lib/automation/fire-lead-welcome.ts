/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, sendSms } from "@/lib/messaging";
import { RULE_BY_KEY } from "@/lib/automation-defaults";
import { renderTemplate } from "@/lib/templates";

/**
 * Fires the new_lead_welcome automation for a freshly-created lead.
 *
 * Designed to be called fire-and-forget from every lead-creation path
 * (website webhook, manual entry). Guarantees:
 *  - Idempotent per lead: skips when a non-failed send already exists in
 *    communications for this lead + rule (failed sends may retry).
 *  - Respects the gym's automation configuration; falls back to platform
 *    defaults when the gym has no row yet. Rule ships disabled by default —
 *    the gym opts in via Settings → Automation.
 *  - Never throws into the caller's request path: callers should .catch().
 */

const RULE_KEY = "new_lead_welcome" as const;

export async function fireLeadWelcome(params: {
  gymId: string;
  lead: { id: string; name: string; email: string | null; phone: string | null };
}): Promise<void> {
  const admin = createAdminClient() as any;
  const tag = `[automation/new-lead] lead=${params.lead.id}`;

  // Idempotency — any prior non-failed send for this lead+rule means done.
  const { data: prior } = await admin
    .from("communications")
    .select("id")
    .eq("rule_key", RULE_KEY)
    .eq("recipient_id", params.lead.id)
    .neq("status", "failed")
    .limit(1);
  if (prior && prior.length > 0) {
    console.log(`${tag} result=skipped reason=already_sent`);
    return;
  }

  const [{ data: gym }, { data: rule }] = await Promise.all([
    admin.from("gyms").select("id, name").eq("id", params.gymId).maybeSingle(),
    admin
      .from("automation_rules")
      .select("enabled, channel_email, channel_sms, email_subject, email_body, sms_body")
      .eq("gym_id", params.gymId)
      .eq("rule_key", RULE_KEY)
      .maybeSingle(),
  ]);
  if (!gym) return;

  const def = RULE_BY_KEY[RULE_KEY];
  const enabled = rule?.enabled ?? def.default_enabled;
  if (!enabled) {
    console.log(`${tag} result=skipped reason=rule_disabled`);
    return;
  }

  const firstName = (params.lead.name ?? "there").split(" ")[0];
  const vars: Record<string, string> = {
    gym_name: gym.name,
    student_name: params.lead.name ?? "",
    first_name: firstName,
  };

  const channelEmail = rule?.channel_email ?? def.default_channel_email;
  const channelSms = rule?.channel_sms ?? def.default_channel_sms;
  const logs: any[] = [];

  if (channelEmail && params.lead.email) {
    const subject = renderTemplate(rule?.email_subject ?? def.default_email_subject, vars);
    const body = renderTemplate(rule?.email_body ?? def.default_email_body, vars);
    const r = await sendEmail({ to: params.lead.email, fromName: gym.name, subject, body });
    logs.push({
      gym_id: params.gymId,
      rule_key: RULE_KEY,
      channel: "email",
      status: r.ok ? r.status : "failed",
      recipient_id: params.lead.id,
      recipient_kind: "lead",
      to_address: params.lead.email,
      subject,
      body,
      provider_id: r.ok ? (r as any).providerId ?? null : null,
      error: r.ok ? null : (r as any).error ?? "send failed",
    });
  }

  if (channelSms && params.lead.phone) {
    const body = renderTemplate(rule?.sms_body ?? def.default_sms_body, vars);
    const r = await sendSms({ to: params.lead.phone, body });
    logs.push({
      gym_id: params.gymId,
      rule_key: RULE_KEY,
      channel: "sms",
      status: r.ok ? r.status : "failed",
      recipient_id: params.lead.id,
      recipient_kind: "lead",
      to_address: params.lead.phone,
      subject: null,
      body,
      provider_id: r.ok ? (r as any).providerId ?? null : null,
      error: r.ok ? null : (r as any).error ?? "send failed",
    });
  }

  if (logs.length > 0) {
    await admin.from("communications").insert(logs);
  }
  console.log(`${tag} result=done channels=${logs.map((l) => l.channel).join(",") || "none"}`);
}
