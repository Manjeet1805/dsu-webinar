-- Run once in Supabase → SQL Editor (project region: EU, e.g. Frankfurt)

create table if not exists public.registrations (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  email                 text not null unique,
  first_name            text not null,
  phone                 text not null,
  consent_marketing     boolean not null default false,
  consent_marketing_at  timestamptz,
  consent_version       text,
  utm                   jsonb not null default '{}'::jsonb,
  page                  text
);

-- SECURITY: turn on Row Level Security and add NO policies.
-- Result: the public (anon) key can neither read nor write anything.
-- Only the server (service role key in Vercel env vars) can insert/read.
alter table public.registrations enable row level security;

-- Extra safety: remove default grants for the public roles
revoke all on public.registrations from anon, authenticated;

-- The server (service role) needs explicit rights, because "grant API access to new tables automatically" is off
grant all on public.registrations to service_role;

-- Handy view for exports (run inside the Supabase dashboard only)
-- select first_name, email, phone, consent_marketing, created_at from public.registrations order by created_at desc;
