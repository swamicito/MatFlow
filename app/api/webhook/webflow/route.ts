import { NextRequest, NextResponse } from "next/server";
import { fireLeadWelcome } from "@/lib/automation/fire-lead-welcome";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractUtmFromPayload } from "@/lib/utm-server";

export async function POST(request: NextRequest) {
  try {
    // ── Parse JSON or HTML-form posts ──────────────────────────────────────
    // Native HTML forms post application/x-www-form-urlencoded (or multipart
    // when a file input exists); fetch()/Zapier/Webflow send JSON. Accept
    // both so any website can integrate without custom scripting.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let body: Record<string, any> = {};
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      formData.forEach((value, key) => {
        if (typeof value === "string") body[key] = value;
      });
    } else {
      body = await request.json();
    }

    // ── Honeypot spam trap ─────────────────────────────────────────────────
    // Bots fill every field, humans never see the hidden one. Silently
    // accept-and-drop so spammers get no signal. "_gotcha" is the common
    // convention; "_hp" is our documented field name.
    if ((body._hp ?? "").trim() || (body._gotcha ?? "").trim()) {
      return NextResponse.json({ success: true });
    }

    // ── Required fields ────────────────────────────────────────────────────
    const name  = (body.name  ?? "").trim();
    const phone = (body.phone ?? "").trim();

    if (!name || !phone) {
      return NextResponse.json(
        { success: false, error: "name and phone are required" },
        { status: 400 },
      );
    }

    const email  = (body.email  ?? null) || null;
    const notes  = (body.notes  ?? null) || null;
    // Allow the form to pass a custom source label; fall back to "Website".
    const source = (body.source ?? "Website") || "Website";

    // ── UTM + attribution extraction ───────────────────────────────────────
    // extractUtmFromPayload checks for standard UTM names (utm_source, etc.)
    // as well as camelCase and human-friendly variants sent by Webflow forms.
    // It also auto-generates source_label from utm_source + utm_campaign.
    const attribution = extractUtmFromPayload(body);

    // ── Gym lookup ─────────────────────────────────────────────────────────
    // gym_slug must be provided in the form payload or via the
    // WEBFLOW_DEFAULT_GYM_SLUG environment variable (site-level fallback).
    // This makes the webhook multi-tenant: any gym can point their Webflow
    // form at this endpoint and pass their own slug.
    const gymSlug: string | null =
      (body.gym_slug ?? "").trim() || process.env.WEBFLOW_DEFAULT_GYM_SLUG || null;

    if (!gymSlug) {
      return NextResponse.json(
        {
          success: false,
          error:
            "gym_slug is required. Pass it as a hidden field in your Webflow form " +
            "or set WEBFLOW_DEFAULT_GYM_SLUG in your environment variables.",
        },
        { status: 400 },
      );
    }

    const supabase = createAdminClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: gym, error: gymError } = await (supabase as any)
      .from("gyms")
      .select("id")
      .eq("slug", gymSlug)
      .maybeSingle();

    if (gymError || !gym) {
      return NextResponse.json(
        { success: false, error: `Gym not found for slug: ${gymSlug}` },
        { status: 404 },
      );
    }

    // ── Insert lead ────────────────────────────────────────────────────────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: inserted, error: insertError } = await (supabase as any).from("leads").insert({
      gym_id: gym.id,
      name,
      email,
      phone,
      source,
      notes,
      status: "new",
      // Attribution — all fields are null when not supplied by the form.
      utm_source:   attribution.utm_source,
      utm_medium:   attribution.utm_medium,
      utm_campaign: attribution.utm_campaign,
      utm_term:     attribution.utm_term,
      utm_content:  attribution.utm_content,
      landing_page: attribution.landing_page,
      referrer:     attribution.referrer,
      source_label: attribution.source_label,
    }).select("id").single();

    if (insertError) {
      console.error("[webflow webhook] insert error:", insertError);
      return NextResponse.json(
        { success: false, error: insertError.message },
        { status: 500 },
      );
    }

    if (inserted?.id) {
      // Awaited (not fire-and-forget): on serverless, floating promises can be
      // frozen when the response flushes. The welcome send is one email/SMS —
      // the added latency is trivial next to losing the message.
      await fireLeadWelcome({
        gymId: gym.id,
        lead: { id: inserted.id as string, name, email, phone },
      }).catch((e) => console.error("[webflow webhook] lead welcome fire error:", e));
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[webflow webhook] crash:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
