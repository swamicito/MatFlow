-- Email capture for the pre-launch countdown page (/launch).
-- Platform-level (not gym-scoped): one row per interested email.
create table if not exists public.launch_interest (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique,
  created_at timestamptz not null default now()
);

alter table public.launch_interest enable row level security;

-- No public policies: only the service role (server action) writes/reads.
