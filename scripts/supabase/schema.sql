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

-- Community dive sites -------------------------------------------------------------
-- Sites that users added themselves and chose to share with everyone. Read by
-- anyone (also without signing in), written only through the functions below,
-- which validate the data, limit how much one account can add and hide a site
-- after reports from several people. An admin (public.admins) can approve,
-- hide or remove any site.
create table if not exists public.community_sites (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  local_key text not null,
  name text not null,
  region text,
  cc text,
  lat double precision not null,
  lon double precision not null,
  status text not null default 'visible',
  reports int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_name check (char_length(name) between 3 and 60 and name ~ '[[:alpha:]]{2}' and name !~* '(https?:|www\.|@|\.(com|pl|net|org)\M)'),
  constraint community_region check (region is null or char_length(region) <= 80),
  constraint community_cc check (cc is null or cc ~ '^[A-Z]{2}$'),
  constraint community_pos check (lat between -85 and 85 and lon between -180 and 180 and not (abs(lat) < 0.05 and abs(lon) < 0.05)),
  constraint community_status check (status in ('visible', 'approved', 'hidden', 'removed'))
);
create unique index if not exists community_sites_owner_key on public.community_sites (owner, local_key);
create index if not exists community_sites_updated on public.community_sites (updated_at);
create index if not exists community_sites_pos on public.community_sites (lat, lon);

create table if not exists public.community_reports (
  site_id uuid not null references public.community_sites on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  reason text check (reason is null or char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (site_id, user_id)
);
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.community_sites enable row level security;
alter table public.community_reports enable row level security;
alter table public.admins enable row level security;

drop policy if exists "community readable" on public.community_sites;
create policy "community readable" on public.community_sites for select to anon, authenticated
  using (status in ('visible', 'approved') or owner = auth.uid());

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- Changes since a moment (hidden and removed sites come without name, so the app drops them).
create or replace function public.community_sites_since(since timestamptz)
returns table (id uuid, name text, region text, cc text, lat double precision, lon double precision, status text, mine boolean, updated_at timestamptz)
language sql security definer stable set search_path = public as $$
  select s.id,
    case when s.status in ('visible', 'approved') then s.name end,
    case when s.status in ('visible', 'approved') then s.region end,
    s.cc,
    case when s.status in ('visible', 'approved') then s.lat else 0 end,
    case when s.status in ('visible', 'approved') then s.lon else 0 end,
    s.status, s.owner = auth.uid(), s.updated_at
  from public.community_sites s
  where s.updated_at >= coalesce(since, '-infinity'::timestamptz)
  order by s.updated_at, s.id
  limit 2000
$$;

-- Publishes (or updates) one of my sites; returns its id. Errors are short codes the app translates.
create or replace function public.publish_community_site(p_key text, p_name text, p_region text, p_cc text, p_lat double precision, p_lon double precision)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  r text := nullif(left(regexp_replace(btrim(coalesce(p_region, '')), '\s+', ' ', 'g'), 80), '');
  c text := case when upper(p_cc) ~ '^[A-Z]{2}$' then upper(p_cc) end;
  existing public.community_sites;
  twin uuid;
  result uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_key is null or char_length(p_key) > 64 then raise exception 'bad_key'; end if;
  if (select count(*) from public.community_sites where owner = me and status = 'hidden') >= 5 then raise exception 'blocked'; end if;
  select * into existing from public.community_sites where owner = me and local_key = p_key;
  if found then
    -- A site hidden by moderation stays hidden, also after editing.
    update public.community_sites set name = n, region = r, cc = c, lat = p_lat, lon = p_lon,
      status = case when status = 'removed' then 'visible' else status end, updated_at = now()
    where id = existing.id;
    return existing.id;
  end if;
  if (select count(*) from public.community_sites where owner = me and created_at > now() - interval '1 day') >= 30 then raise exception 'limit_day'; end if;
  if (select count(*) from public.community_sites where owner = me) >= 500 then raise exception 'limit_total'; end if;
  -- The same place under the same name already shared by someone else: no copy.
  select id into twin from public.community_sites
  where status in ('visible', 'approved') and lower(name) = lower(n)
    and abs(lat - p_lat) < 0.002 and abs(lon - p_lon) < 0.003
  limit 1;
  if twin is not null then return twin; end if;
  insert into public.community_sites (owner, local_key, name, region, cc, lat, lon)
  values (me, p_key, n, r, c, p_lat, p_lon) returning id into result;
  return result;
end $$;

-- Stops sharing one of my sites.
create or replace function public.unpublish_community_site(p_key text) returns void
language sql security definer set search_path = public as $$
  update public.community_sites set status = 'removed', updated_at = now()
  where owner = auth.uid() and local_key = p_key and status in ('visible', 'approved')
$$;

-- Reports a site as junk. Three reports from different people hide it until an admin looks.
create or replace function public.report_community_site(p_id uuid, p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  total int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.community_sites where id = p_id and owner = me) then raise exception 'own_site'; end if;
  if (select count(*) from public.community_reports where user_id = me and created_at > now() - interval '1 day') >= 20 then raise exception 'limit_day'; end if;
  insert into public.community_reports (site_id, user_id, reason) values (p_id, me, left(p_reason, 200)) on conflict do nothing;
  select count(*) into total from public.community_reports where site_id = p_id;
  update public.community_sites set reports = total,
    status = case when status = 'visible' and total >= 3 then 'hidden' else status end,
    updated_at = case when status = 'visible' and total >= 3 then now() else updated_at end
  where id = p_id;
  return total;
end $$;

-- Admin: sites with reports or hidden, newest first.
create or replace function public.community_moderation()
returns table (id uuid, name text, region text, cc text, lat double precision, lon double precision, status text, reports int, reasons text, owner_name text, owner_hidden bigint, created_at timestamptz)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  return query
    select s.id, s.name, s.region, s.cc, s.lat, s.lon, s.status, s.reports,
      (select string_agg(distinct r.reason, ' · ') from public.community_reports r where r.site_id = s.id and r.reason is not null),
      (select p.display_name from public.profiles p where p.id = s.owner),
      (select count(*) from public.community_sites o where o.owner = s.owner and o.status = 'hidden'),
      s.created_at
    from public.community_sites s
    where s.reports > 0 or s.status = 'hidden'
    order by (s.status = 'hidden') desc, s.reports desc, s.created_at desc
    limit 200;
end $$;

-- Admin: approve (no more auto-hiding), hide, show again or remove a site.
create or replace function public.moderate_community_site(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_status not in ('visible', 'approved', 'hidden', 'removed') then raise exception 'bad_status'; end if;
  if p_status in ('visible', 'approved') then delete from public.community_reports where site_id = p_id; end if;
  update public.community_sites set status = p_status, updated_at = now(),
    reports = case when p_status in ('visible', 'approved') then 0 else reports end
  where id = p_id;
end $$;

grant usage on schema public to anon;
revoke all on public.community_sites, public.community_reports, public.admins from anon, authenticated;
grant select on public.community_sites to anon, authenticated;
revoke execute on function public.is_admin(), public.community_sites_since(timestamptz),
  public.publish_community_site(text, text, text, text, double precision, double precision), public.unpublish_community_site(text),
  public.report_community_site(uuid, text), public.community_moderation(), public.moderate_community_site(uuid, text) from public, anon;
grant execute on function public.community_sites_since(timestamptz) to anon, authenticated;
grant execute on function public.is_admin(), public.publish_community_site(text, text, text, text, double precision, double precision),
  public.unpublish_community_site(text), public.report_community_site(uuid, text), public.community_moderation(),
  public.moderate_community_site(uuid, text) to authenticated;
