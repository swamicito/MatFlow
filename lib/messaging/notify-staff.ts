/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/messaging";
import { can } from "@/lib/permissions";
import type { UserRole } from "@/lib/supabase/types";

/**
 * Notifies gym staff when a student sends a message.
 *
 * Mirror of notify-student.ts, in the opposite direction. Guarantees:
 *  - Gym-scoped: recipients are resolved strictly through the conversation's
 *    own gym_id — no other gym's staff can ever be notified.
 *  - Permission-aware: only members whose role can view_messages.
 *  - Self-exclusion: a dual-role user (staff who also trains) is not emailed
 *    about their own message.
 *  - Debounced: at most one email per staff member per conversation per
 *    DEBOUNCE_MINUTES, persisted in message_staff_notifications.
 *  - Fire-and-forget semantics: callers must catch — a notification failure
 *    must never fail the message send itself.
 */

const DEBOUNCE_MINUTES = 10;
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mat-flow.net";

type NotifyInput = {
  conversationId: string;
  gymId: string;
  studentName: string;
  /** student id of the sender — used to exclude dual-role staff recipients. */
  senderStudentId: string;
  content: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function notifyHtml(studentName: string, gymName: string, preview: string, url: string): string {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>New message from ${escapeHtml(studentName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#000000;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;">
<tr><td align="center" bgcolor="#000000" style="background-color:#000000;padding:56px 24px 64px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
    <tr><td align="center" bgcolor="#000000" style="background-color:#000000;padding-bottom:40px;">
      <a href="${SITE}" style="text-decoration:none;">
        <img src="${SITE}/logo-full.png" alt="MatFlow" width="180" height="35"
             style="display:block;border:0;outline:none;width:180px;height:35px;" />
      </a>
    </td></tr>
    <tr><td bgcolor="#0a0a0a" style="background-color:#0a0a0a;border:1px solid #1f1f1f;border-radius:16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td align="center" style="padding:44px 36px 0;">
          <h1 style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:22px;font-weight:700;line-height:1.3;color:#ffffff;letter-spacing:-0.3px;">
            ${escapeHtml(studentName)} messaged you
          </h1>
        </td></tr>
        <tr><td align="center" style="padding:20px 36px 8px;">
          <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.65;color:#9CA3AF;font-style:italic;">
            &ldquo;${escapeHtml(preview)}&rdquo;
          </p>
        </td></tr>
        <tr><td align="center" style="padding:24px 36px 44px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
            <tr>
              <td align="center" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:10px;">
                <a href="${url}"
                   style="display:inline-block;padding:14px 36px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;">
                  Reply in MatFlow &rarr;
                </a>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
    <tr><td align="center" bgcolor="#000000" style="background-color:#000000;padding-top:32px;">
      <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6B7280;">
        You received this because you are staff at ${escapeHtml(gymName)} on MatFlow.
      </p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

export async function notifyStaffOfStudentMessage(input: NotifyInput): Promise<void> {
  const tag = `[messaging/staff] conversation=${input.conversationId}`;
  const admin = createAdminClient() as any;

  // Resolve the conversation strictly by (id, gym_id).
  const { data: conv } = await admin
    .from("conversations")
    .select("id, gym_id, gyms(name)")
    .eq("id", input.conversationId)
    .eq("gym_id", input.gymId)
    .maybeSingle();

  if (!conv) {
    console.log(`${tag} result=skipped reason=conversation_not_in_gym`);
    return;
  }

  const gymName: string =
    (Array.isArray(conv.gyms) ? conv.gyms[0]?.name : conv.gyms?.name) ?? "your gym";
  const threadUrl = `${SITE}/messages/${input.conversationId}`;
  const preview =
    input.content.length > 140 ? `${input.content.slice(0, 137)}…` : input.content;

  // Staff of THIS gym whose role can view messages.
  const { data: members } = await admin
    .from("user_gyms")
    .select("user_id, role")
    .eq("gym_id", input.gymId);

  const recipients = (members ?? []).filter((m: any) =>
    can(m.role as UserRole, "view_messages"),
  );

  if (recipients.length === 0) {
    console.log(`${tag} result=skipped reason=no_staff_recipients`);
    return;
  }

  // Exclude the sender when they are also a staff user (dual-role accounts).
  const { data: senderAuth } = await admin
    .from("student_auth")
    .select("auth_user_id")
    .eq("student_id", input.senderStudentId)
    .maybeSingle();
  const senderUserId: string | null = senderAuth?.auth_user_id ?? null;

  // Debounce window.
  const cutoff = new Date(Date.now() - DEBOUNCE_MINUTES * 60 * 1000).toISOString();
  const { data: recent } = await admin
    .from("message_staff_notifications")
    .select("user_id")
    .eq("conversation_id", input.conversationId)
    .gte("last_notified_at", cutoff);
  const recentlyNotified = new Set((recent ?? []).map((r: any) => r.user_id as string));

  for (const m of recipients) {
    const userId: string = m.user_id;
    if (userId === senderUserId) {
      console.log(`${tag} user=${userId} result=skipped reason=is_sender`);
      continue;
    }
    if (recentlyNotified.has(userId)) {
      console.log(`${tag} user=${userId} result=skipped reason=debounced`);
      continue;
    }

    // Resolve the staff member's email from auth.
    const { data: userRes, error: userErr } = await admin.auth.admin.getUserById(userId);
    const email: string | null = userRes?.user?.email ?? null;
    if (userErr || !email) {
      console.log(`${tag} user=${userId} result=skipped reason=no_email`);
      continue;
    }

    const r = await sendEmail({
      to: email,
      fromName: "MatFlow",
      subject: `${input.studentName} messaged ${gymName}`,
      body: [
        `${input.studentName} sent a message to ${gymName}:`,
        ``,
        `"${preview}"`,
        ``,
        `Reply in MatFlow: ${threadUrl}`,
      ].join("\n"),
      html: notifyHtml(input.studentName, gymName, preview, threadUrl),
    });

    console.log(`${tag} user=${userId} result=${r.ok ? "sent" : "failed"}`);

    if (r.ok) {
      await admin.from("message_staff_notifications").upsert(
        {
          conversation_id: input.conversationId,
          user_id: userId,
          last_notified_at: new Date().toISOString(),
        },
        { onConflict: "conversation_id,user_id" },
      );
    }
  }
}
