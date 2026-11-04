-- Lucky Cat gym-scoped product fixes
-- 1. Text-based, enableable waiver templates + immutable signed snapshots
-- 2. Cash/Zelle membership plans and current-period payment tracking
-- 3. Optional class capacity (null = unlimited)

-- ────────────────────────────────────────────────────────────────────────────
-- Waiver templates: plain-text/markdown body and enable/disable switch
-- ────────────────────────────────────────────────────────────────────────────

alter table public.waiver_templates
  add column if not exists body text,
  add column if not exists enabled boolean not null default true;

create index if not exists waiver_templates_gym_enabled_idx
  on public.waiver_templates (gym_id, enabled, required);

-- ────────────────────────────────────────────────────────────────────────────
-- Signed waivers: store which template was signed and the exact text shown
-- ────────────────────────────────────────────────────────────────────────────

alter table public.waivers
  add column if not exists waiver_template_id uuid references public.waiver_templates(id) on delete set null,
  add column if not exists waiver_title_snapshot text,
  add column if not exists waiver_body_snapshot text;

create index if not exists waivers_template_idx
  on public.waivers (waiver_template_id);

-- ────────────────────────────────────────────────────────────────────────────
-- Manual payment methods for membership plans and memberships
-- ────────────────────────────────────────────────────────────────────────────

alter table public.membership_plans
  add column if not exists payment_method text not null default 'card';

alter table public.membership_plans
  drop constraint if exists membership_plans_payment_method_check;
alter table public.membership_plans
  add constraint membership_plans_payment_method_check
  check (payment_method in ('card', 'cash', 'zelle'));

alter table public.memberships
  add column if not exists payment_method text not null default 'card',
  add column if not exists manual_payment_status text not null default 'unpaid',
  add column if not exists manual_period_start date,
  add column if not exists manual_period_end date,
  add column if not exists manual_paid_period_start date,
  add column if not exists manual_paid_at timestamptz,
  add column if not exists manual_reminder_period_start date;

alter table public.memberships
  drop constraint if exists memberships_payment_method_check;
alter table public.memberships
  add constraint memberships_payment_method_check
  check (payment_method in ('card', 'cash', 'zelle'));

alter table public.memberships
  drop constraint if exists memberships_manual_payment_status_check;
alter table public.memberships
  add constraint memberships_manual_payment_status_check
  check (manual_payment_status in ('unpaid', 'paid'));

create index if not exists memberships_manual_reminder_idx
  on public.memberships (payment_method, manual_payment_status, manual_period_start)
  where payment_method in ('cash', 'zelle');

-- ────────────────────────────────────────────────────────────────────────────
-- Gym Zelle details used by manual-payment reminders
-- ────────────────────────────────────────────────────────────────────────────

alter table public.gyms
  add column if not exists zelle_handle text,
  add column if not exists zelle_note text;

-- ────────────────────────────────────────────────────────────────────────────
-- Class capacity: optional maximum; NULL means unlimited
-- ────────────────────────────────────────────────────────────────────────────

alter table public.classes
  alter column capacity drop not null,
  alter column capacity drop default;

alter table public.classes
  drop constraint if exists classes_capacity_check;
alter table public.classes
  add constraint classes_capacity_check
  check (capacity is null or capacity > 0);
