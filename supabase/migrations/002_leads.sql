-- Demo-request leads from the sales page (/home → /api/lead).
--
-- Insert-only for the public (anon) key: the website can add a lead, but the
-- public key cannot read, change or delete leads. Read them in the Supabase
-- dashboard (Table Editor → leads) or with the service role.

create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 120),
  agency      text not null check (char_length(agency) between 1 and 160),
  email       text not null check (char_length(email) between 5 and 200 and email like '%_@_%._%'),
  role        text check (char_length(role) <= 60),
  phone       text check (char_length(phone) <= 40),
  crew_size   text check (char_length(crew_size) <= 40),
  message     text check (char_length(message) <= 2000),
  source      text check (char_length(source) <= 60),
  utm         jsonb not null default '{}'::jsonb check (pg_column_size(utm) <= 2000)
);

alter table public.leads enable row level security;

revoke all on public.leads from anon, authenticated;
grant insert on public.leads to anon, authenticated;

drop policy if exists "public can submit a lead" on public.leads;
create policy "public can submit a lead"
  on public.leads for insert
  to anon, authenticated
  with check (true);

-- No select/update/delete policy on purpose: leads are not readable with the
-- public key.
