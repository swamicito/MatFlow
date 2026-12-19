-- Messaging tables: explicit RLS lockdown (default-deny).
--
-- Background: the messaging tables (conversations, messages,
-- conversation_participants) had RLS enabled opportunistically but no
-- migration documented the posture. message_staff_notifications (0034)
-- shipped WITHOUT RLS — writable by anyone holding the public anon key.
--
-- This migration makes the posture explicit and complete. The design:
--
--   NO POLICIES = default-deny for anon and authenticated roles.
--
-- All application access flows through server actions using the service
-- role, which bypasses RLS — and those actions enforce gym tenancy in
-- application code (verifyGymAccess + per-query gym scoping). Since nothing
-- in the product reads or writes these tables directly from the browser,
-- opening any policy would only widen the attack surface for zero benefit.
--
-- FUTURE — realtime upgrade path:
-- postgres_changes events respect SELECT policies, so turning on live
-- message streaming requires deliberately-scoped policies first. The
-- intended shapes (review carefully before applying):
--
--   -- staff read access to their own gym's conversations
--   create policy "conversations_staff_select" on public.conversations
--     for select to authenticated
--     using (exists (
--       select 1 from public.user_gyms ug
--       where ug.gym_id = conversations.gym_id
--         and ug.user_id = auth.uid()
--     ));
--
--   -- portal members read conversations they participate in
--   create policy "conversations_member_select" on public.conversations
--     for select to authenticated
--     using (exists (
--       select 1 from public.conversation_participants cp
--       join public.student_auth sa on sa.student_id = cp.student_id
--       where cp.conversation_id = conversations.id
--         and sa.auth_user_id = auth.uid()
--     ));
--
--   -- messages inherit access through their conversation (both cases above)
--   -- inserts must additionally pin sender identity: sender_type = 'student'
--   -- with sender_id owned by auth.uid() via student_auth, or sender_type =
--   -- 'owner' with staff membership. Never trust client-supplied sender fields.
--
-- Note: the two debounce tables (message_notifications,
-- message_staff_notifications) are internal bookkeeping — they should NEVER
-- get policies; only the service role may touch them.

alter table public.conversations                 enable row level security;
alter table public.messages                      enable row level security;
alter table public.conversation_participants     enable row level security;
alter table public.message_notifications         enable row level security;
alter table public.message_staff_notifications   enable row level security;
