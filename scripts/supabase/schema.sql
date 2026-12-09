-- SafetyStop cloud schema. Idempotent: safe to run again after changes.
-- Nothing is shared by default: backups are private, sites and dives are
-- visible only to the people or groups their owner chose.

create extension if not exists pgcrypto;

-- People ------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profiles readable by signed-in users" on public.profiles;
create policy "profiles readable by signed-in users" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles own" on public.profiles;
create policy "profiles own" on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Backups of the whole logbook (SQLite snapshots in storage) ----------------
create table if not exists public.backups (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  path text not null,
  size_bytes bigint,
  dives int,
  device text,
  app_version text
);
alter table public.backups enable row level security;
drop policy if exists "backups own" on public.backups;
create policy "backups own" on public.backups for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit)
values ('backups', 'backups', false, 52428800)
on conflict (id) do nothing;
drop policy if exists "backup files own" on storage.objects;
create policy "backup files own" on storage.objects for all to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);

-- Groups of friends -----------------------------------------------------------
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

create or replace function public.is_member(g uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = g and user_id = auth.uid())
$$;

create or replace function public.add_owner_as_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.group_members (group_id, user_id) values (new.id, new.owner) on conflict do nothing;
  return new;
end $$;
drop trigger if exists groups_owner_member on public.groups;
create trigger groups_owner_member after insert on public.groups for each row execute function public.add_owner_as_member();

-- Joins a group by its invite code; returns the group id (null if the code is wrong).
create or replace function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select id into g from public.groups where invite_code = upper(trim(code));
  if g is null then return null; end if;
  insert into public.group_members (group_id, user_id) values (g, auth.uid()) on conflict do nothing;
  return g;
end $$;

drop policy if exists "groups visible to members" on public.groups;
create policy "groups visible to members" on public.groups for select to authenticated using (owner = auth.uid() or public.is_member(id));
drop policy if exists "groups create" on public.groups;
create policy "groups create" on public.groups for insert to authenticated with check (owner = auth.uid());
drop policy if exists "groups owner edits" on public.groups;
create policy "groups owner edits" on public.groups for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "groups owner deletes" on public.groups;
create policy "groups owner deletes" on public.groups for delete to authenticated using (owner = auth.uid());

drop policy if exists "members visible to members" on public.group_members;
create policy "members visible to members" on public.group_members for select to authenticated using (public.is_member(group_id));
drop policy if exists "members leave or owner removes" on public.group_members;
create policy "members leave or owner removes" on public.group_members for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_id and g.owner = auth.uid()));

-- Shared dive sites and dives (to a group or to one person) ---------------------
create table if not exists public.shared_sites (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  group_id uuid references public.groups on delete cascade,
  recipient uuid references auth.users on delete cascade,
  name text not null,
  region text,
  country text,
  lat double precision,
  lon double precision,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (group_id is not null or recipient is not null)
);
create table if not exists public.shared_dives (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  group_id uuid references public.groups on delete cascade,
  recipient uuid references auth.users on delete cascade,
  dive_time text not null,          -- local wall-clock time, like in the app
  duration_sec int,
  max_depth real,
  temp_min real,
  site_name text,
  region text,
  lat double precision,
  lon double precision,
  created_at timestamptz not null default now(),
  check (group_id is not null or recipient is not null)
);
alter table public.shared_sites enable row level security;
alter table public.shared_dives enable row level security;

do $$
declare t text;
begin
  foreach t in array array['shared_sites', 'shared_dives'] loop
    execute format('drop policy if exists "read shared" on public.%I', t);
    execute format('create policy "read shared" on public.%I for select to authenticated using (owner = auth.uid() or recipient = auth.uid() or (group_id is not null and public.is_member(group_id)))', t);
    execute format('drop policy if exists "share own" on public.%I', t);
    execute format('create policy "share own" on public.%I for insert to authenticated with check (owner = auth.uid() and (group_id is null or public.is_member(group_id)))', t);
    execute format('drop policy if exists "edit own" on public.%I', t);
    execute format('create policy "edit own" on public.%I for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid())', t);
    execute format('drop policy if exists "delete own" on public.%I', t);
    execute format('create policy "delete own" on public.%I for delete to authenticated using (owner = auth.uid())', t);
  end loop;
end $$;

-- Groups: what the app needs on top of the tables above ---------------------------
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.shared_sites add column if not exists local_id text;
alter table public.shared_sites add column if not exists catalog_id text;
alter table public.shared_sites add column if not exists dives int;
-- Sharing the same site again updates it instead of adding a copy.
create unique index if not exists shared_sites_owner_group_local on public.shared_sites (owner, group_id, local_id);

-- My groups with member and site counts (row-level security applies).
create or replace function public.my_groups()
returns table (id uuid, name text, owner uuid, invite_code text, created_at timestamptz, members bigint, sites bigint)
language sql stable set search_path = public as $$
  select g.id, g.name, g.owner, g.invite_code, g.created_at,
    (select count(*) from public.group_members m where m.group_id = g.id),
    (select count(*) from public.shared_sites s where s.group_id = g.id)
  from public.groups g
  where public.is_member(g.id)
  order by g.created_at
$$;

-- A friend's account by e-mail, to share with one person.
create or replace function public.find_user(email text) returns uuid
language sql security definer stable set search_path = public, auth as $$
  select id from auth.users where lower(auth.users.email) = lower(trim(find_user.email)) limit 1
$$;
revoke all on function public.find_user(text) from anon;

-- Privileges for the app's signed-in users (row-level security above decides
-- which rows). Anonymous visitors get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.backups, public.groups, public.group_members, public.shared_sites, public.shared_dives
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_member(uuid), public.join_group(text), public.find_user(text), public.my_groups() to authenticated;
revoke all on
  public.profiles, public.backups, public.groups, public.group_members, public.shared_sites, public.shared_dives
  from anon;
revoke execute on function public.join_group(text), public.find_user(text), public.my_groups() from anon, public;
