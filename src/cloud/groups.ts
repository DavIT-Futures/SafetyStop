/**
 * Groups of diving friends (Supabase): create, join with a code, leave.
 * Sharing is on demand: you pick which of your sites the group sees, and you
 * pick what to take from the group (fill in missing GPS, add new sites).
 * Nothing changes in the logbook without a backup first.
 */
import type { Session } from '@supabase/supabase-js';

import { backupNow, listSites, saveSite, Site } from '@/db/database';
import { batchChanges } from '@/db/store';
import { diag } from '@/diagnostics';
import { tr } from '@/i18n';

import { cloud } from './cloud';
import type { MergeItem } from './merge';
import { googleAvailable, googleRestore, refreshSupabaseLink } from './google';

export { planMerge, type MergeItem } from './merge';

export const INVITE_BASE = 'https://davit-futures.github.io/SafetyStop/join/';

export type Group = {
  id: string;
  name: string;
  owner: string;
  inviteCode: string;
  createdAt: string;
  members: number;
  sites: number;
};

export type Member = { userId: string; name: string; joinedAt: string; isOwner: boolean; isMe: boolean };

export type SharedSite = {
  id: string;
  owner: string;
  ownerName: string;
  isMine: boolean;
  localId: string | null;
  catalogId: string | null;
  name: string;
  region: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  dives: number | null;
  updatedAt: string;
};

const db = () => {
  const c = cloud();
  if (!c) throw new Error(tr('Chmura nie jest skonfigurowana.'));
  return c;
};

const fail = (what: string, error: { message: string } | null) => {
  if (!error) return;
  diag('GROUPS', `${what}: ${error.message}`);
  throw new Error(error.message);
};

/**
 * A Supabase session for groups. Signing in with Google also signs in to
 * Supabase; if that link is missing (older sign-in, expired), it is made again
 * here with a fresh Google token.
 */
export async function groupSession(): Promise<Session> {
  const c = db();
  const existing = (await c.auth.getSession()).data.session;
  if (existing) return existing;
  if (googleAvailable() && (await googleRestore())) {
    await refreshSupabaseLink();
    const linked = (await c.auth.getSession()).data.session;
    if (linked) return linked;
  }
  throw new Error(tr('Zaloguj się przez Google, żeby korzystać z grup.'));
}

/** My name as friends see it (from the Google account, editable). */
export async function ensureProfile(session: Session, name?: string): Promise<string> {
  const c = db();
  const { data } = await c.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle();
  const meta = session.user.user_metadata as { full_name?: string; name?: string; avatar_url?: string };
  const current = (data as { display_name: string | null } | null)?.display_name ?? null;
  const wanted = name?.trim() || current || meta.full_name || meta.name || session.user.email?.split('@')[0] || 'Nurek';
  if (wanted !== current) {
    const { error } = await c
      .from('profiles')
      .upsert({ id: session.user.id, display_name: wanted, avatar_url: meta.avatar_url ?? null, updated_at: new Date().toISOString() });
    fail('profile', error);
  }
  return wanted;
}

type GroupRow = { id: string; name: string; owner: string; invite_code: string; created_at: string; members: number; sites: number };
const toGroup = (r: GroupRow): Group => ({
  id: r.id,
  name: r.name,
  owner: r.owner,
  inviteCode: r.invite_code,
  createdAt: r.created_at,
  members: Number(r.members),
  sites: Number(r.sites),
});

export async function listGroups(): Promise<Group[]> {
  await groupSession();
  const { data, error } = await db().rpc('my_groups');
  fail('my_groups', error);
  return ((data ?? []) as GroupRow[]).map(toGroup);
}

export async function getGroup(id: string): Promise<Group | null> {
  return (await listGroups()).find((g) => g.id === id) ?? null;
}

export async function createGroup(name: string): Promise<string> {
  const session = await groupSession();
  await ensureProfile(session);
  const { data, error } = await db().from('groups').insert({ name: name.trim() }).select('id').single();
  fail('create group', error);
  diag('GROUPS', 'Group created');
  return (data as { id: string }).id;
}

/** Joins with an invite code; returns the group id, or null for a wrong code. */
export async function joinGroup(code: string): Promise<string | null> {
  const session = await groupSession();
  await ensureProfile(session);
  const { data, error } = await db().rpc('join_group', { code: code.trim().toUpperCase() });
  fail('join group', error);
  if (data) diag('GROUPS', 'Joined a group');
  return (data as string | null) ?? null;
}

export async function leaveGroup(id: string): Promise<void> {
  const session = await groupSession();
  const c = db();
  // My shared sites leave with me.
  fail('unshare on leave', (await c.from('shared_sites').delete().eq('group_id', id).eq('owner', session.user.id)).error);
  fail('leave group', (await c.from('group_members').delete().eq('group_id', id).eq('user_id', session.user.id)).error);
}

export async function deleteGroup(id: string): Promise<void> {
  await groupSession();
  fail('delete group', (await db().from('groups').delete().eq('id', id)).error);
}

export async function renameGroup(id: string, name: string): Promise<void> {
  await groupSession();
  fail('rename group', (await db().from('groups').update({ name: name.trim() }).eq('id', id)).error);
}

export async function listMembers(group: Group): Promise<Member[]> {
  const session = await groupSession();
  const c = db();
  const { data, error } = await c.from('group_members').select('user_id, joined_at').eq('group_id', group.id).order('joined_at');
  fail('members', error);
  const rows = (data ?? []) as { user_id: string; joined_at: string }[];
  const names = await profileNames(rows.map((r) => r.user_id));
  return rows.map((r) => ({
    userId: r.user_id,
    name: names.get(r.user_id) ?? '?',
    joinedAt: r.joined_at,
    isOwner: r.user_id === group.owner,
    isMe: r.user_id === session.user.id,
  }));
}

async function profileNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data, error } = await db().from('profiles').select('id, display_name').in('id', [...new Set(ids)]);
  fail('profiles', error);
  return new Map(((data ?? []) as { id: string; display_name: string | null }[]).map((p) => [p.id, p.display_name ?? '?']));
}

type SharedRow = {
  id: string;
  owner: string;
  local_id: string | null;
  catalog_id: string | null;
  name: string;
  region: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  dives: number | null;
  updated_at: string;
};

export async function listSharedSites(groupId: string): Promise<SharedSite[]> {
  const session = await groupSession();
  const { data, error } = await db()
    .from('shared_sites')
    .select('id, owner, local_id, catalog_id, name, region, country, lat, lon, notes, dives, updated_at')
    .eq('group_id', groupId)
    .order('name');
  fail('shared sites', error);
  const rows = (data ?? []) as SharedRow[];
  const names = await profileNames(rows.map((r) => r.owner));
  return rows.map((r) => ({
    id: r.id,
    owner: r.owner,
    ownerName: names.get(r.owner) ?? '?',
    isMine: r.owner === session.user.id,
    localId: r.local_id,
    catalogId: r.catalog_id,
    name: r.name,
    region: r.region,
    country: r.country,
    lat: r.lat,
    lon: r.lon,
    notes: r.notes,
    dives: r.dives,
    updatedAt: r.updated_at,
  }));
}

const localKey = (s: Site) => `site:${s.id}`;

/**
 * Makes exactly the chosen sites visible in the group: shares new ones,
 * updates ones shared before (name, GPS, notes) and removes deselected ones.
 */
export async function setSharedSites(groupId: string, chosen: Site[], previously: SharedSite[]): Promise<{ shared: number; removed: number }> {
  const session = await groupSession();
  const c = db();
  const now = new Date().toISOString();
  if (chosen.length) {
    const rows = chosen.map((s) => ({
      owner: session.user.id,
      group_id: groupId,
      local_id: localKey(s),
      catalog_id: s.catalogId,
      name: s.name,
      region: s.region,
      country: s.country,
      lat: s.lat,
      lon: s.lon,
      notes: s.notes,
      dives: s.diveCount,
      updated_at: now,
    }));
    fail('share sites', (await c.from('shared_sites').upsert(rows, { onConflict: 'owner,group_id,local_id' })).error);
  }
  const keep = new Set(chosen.map(localKey));
  const remove = previously.filter((p) => p.isMine && !(p.localId && keep.has(p.localId))).map((p) => p.id);
  if (remove.length) fail('unshare sites', (await c.from('shared_sites').delete().in('id', remove)).error);
  diag('GROUPS', `Shared ${chosen.length} sites, removed ${remove.length}`);
  return { shared: chosen.length, removed: remove.length };
}

/* -------------------------------------------------------- taking from the group */

/**
 * Takes the chosen items into my logbook: fills only missing GPS (never
 * overwrites a position I entered) and adds new sites. Backs up first.
 */
export async function applyMerge(items: MergeItem[]): Promise<{ filled: number; added: number }> {
  const todo = items.filter((i) => i.kind !== 'have');
  if (!todo.length) return { filled: 0, added: 0 };
  await backupNow('before-group');
  let filled = 0;
  let added = 0;
  await batchChanges(async () => {
    const current = new Map((await listSites()).map((s) => [s.id, s]));
    for (const item of todo) {
      const s = item.shared;
      if (item.kind === 'fillGps') {
        const mine = current.get(item.mine.id);
        if (!mine || mine.lat !== null || s.lat === null || s.lon === null) continue;
        await saveSite({
          id: mine.id,
          name: mine.name,
          region: mine.region ?? s.region,
          lat: s.lat,
          lon: s.lon,
          notes: mine.notes ?? s.notes,
          country: s.country,
          catalogId: s.catalogId,
        });
        filled++;
      } else if (item.kind === 'new') {
        // A friend's site is not mine to share with everyone.
        await saveSite({ name: s.name, region: s.region, lat: s.lat, lon: s.lon, notes: s.notes, country: s.country, catalogId: s.catalogId, share: false });
        added++;
      }
    }
  });
  diag('GROUPS', `Taken from group: ${filled} GPS, ${added} new sites`);
  return { filled, added };
}

export const inviteLink = (code: string) => `${INVITE_BASE}?c=${encodeURIComponent(code)}`;
