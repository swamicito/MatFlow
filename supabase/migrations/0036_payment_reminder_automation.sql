-- Manual payment reminders as a first-class automation rule + pre-due
-- reminder tracking.
--
-- 'manual_payment_reminder' joins the automation_rule_key enum so cash/zelle
-- payment reminders are configurable per gym (channels, templates) in the
-- same Settings → Automation UI as every other rule, and sends are logged in
-- communications alongside all other automated outreach.

alter type automation_rule_key add value if not exists 'manual_payment_reminder';

-- Tracks the pre-due reminder ("your payment is due in N days") separately
-- from the due-day reminder (manual_reminder_period_start). Stores the
-- period END the pre-reminder was sent for, so each billing period gets at
-- most one pre-reminder and one due-day reminder.
alter table public.memberships
  add column if not exists manual_preminder_period_end date;

-- Re-engagement dedupe: automation_triggers is unique per (student, trigger),
-- which suits one-time events (4th class) but not re-engagement, where the
-- point is to fire once per lapse episode. Track the last lapse-start date
-- we fired for, so a student who lapses, returns, and lapses again can be
-- re-engaged in the new episode while never being spammed twice within one.
alter table public.automation_triggers
  add column if not exists lapse_start date;

-- The uniqueness for re_engagement is enforced in application code
-- (cron checks lapse_start), while one-time triggers keep the existing
-- unique constraint.
