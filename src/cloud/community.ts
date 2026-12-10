/**
 * Community dive sites (Supabase): places that users added themselves and
 * shared with everyone. Everyone gets a local copy (works offline, also
 * without signing in); sharing my own sites needs a Google sign-in.
 *
 * Only sites I marked as shared go out (name, region, country, GPS; never
 * notes or dives). Taking someone's site adds a new site to my logbook and
 * never changes the ones I entered. Moderation is on the server: validation,
 * limits per account, reports (3 people hide a site) and an admin.
 */
import { countryName } from '@/data/catalog';
import { getDb, getMeta, saveSite, setMeta } from '@/db/database';
import { batchChanges, notifyDataChanged } from '@/db/store';
import { diag } from '@/diagnostics';
import { tr } from '@/i18n';

import { cloud } from './cloud';

export type CommunitySite = { id: string; name: string; region: string | null; cc: string | null; lat: number; lon: number };

/** catalog_id of my site taken from a community site. */
export const communityRef = (id: string) => `u:${id}`;
export const isCommunityRef = (catalogId: string | null | undefined) => !!catalogId?.startsWith('u:');

/** Same rules as the server, so the app can say why a site will not be shared. */
export function communityProblem(site: { name: string; lat: number | null; lon: number | null }): string | null {
  const name = site.name.trim().replace(/\s+/g, ' ');
  if (site.lat === null || site.lon === null) return tr('Bez GPS miejsce zostaje tylko u Ciebie.');
  if (Math.abs(site.lat) < 0.05 && Math.abs(site.lon) < 0.05) return tr('Położenie wygląda na błędne (0, 0).');
  if (name.length < 3 || name.length > 60) return tr('Nazwa musi mieć od 3 do 60 znaków.');
  if (!/\p{L}{2}/u.test(name)) return tr('Nazwa musi zawierać litery.');
  if (/(https?:|www\.|@|\.(com|pl|net|org)\b)/i.test(name)) return tr('Nazwa nie może zawierać linków ani adresów.');
  return null;
}

let listCache: { version: string; sites: CommunitySite[] } | null = null;

/** Community sites known on this phone (without my own). */
export async function listCommunitySites(): Promise<CommunitySite[]> {
  const conn = await getDb();
  const version = (await getMeta('communitySince')) ?? '';
  if (listCache?.version === version) return listCache.sites;
  const sites = await conn.getAllAsync<CommunitySite>('SELECT id, name, region, cc, lat, lon FROM community_sites ORDER BY name COLLATE NOCASE');
  listCache = { version, sites };
  return sites;
}

/** My site for a community site: the one I already took, or a new copy (not shared again). */
export async function adoptCommunitySite(s: CommunitySite): Promise<number> {
  const conn = await getDb();
  const existing = await conn.getFirstAsync<{ id: number }>('SELECT id FROM sites WHERE catalog_id = ?', communityRef(s.id));
  if (existing) return existing.id;
  return saveSite({
    name: s.name,
    region: s.region ?? countryName(s.cc),
    lat: s.lat,
    lon: s.lon,
    notes: null,
    country: s.cc,
    catalogId: communityRef(s.id),
    share: false,
  });
}

type SinceRow = { id: string; name: string | null; region: string | null; cc: string | null; lat: number; lon: number; status: string; mine: boolean; updated_at: string };

let running: Promise<void> | null = null;

/**
 * Downloads changes of community sites and sends my shared sites. Quiet:
 * offline or without the cloud it does nothing. At most once an hour unless forced.
 */
export function syncCommunity(options: { force?: boolean } = {}): Promise<void> {
  running ??= (async () => {
    try {
      const last = Number((await getMeta('communitySyncAt')) ?? 0);
      if (!options.force && Date.now() - last < 3600_000) return;
      await download();
      await publishMine();
      await setMeta('communitySyncAt', String(Date.now()));
    } catch (e) {
      diag('COMMUNITY', `Sync failed: ${(e as Error).message}`);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function download(): Promise<void> {
  const c = cloud();
  if (!c) return;
  const conn = await getDb();
  let since = await getMeta('communitySince');
  let added = 0;
  let removed = 0;
  for (let page = 0; page < 25; page++) {
    const { data, error } = await c.rpc('community_sites_since', { since });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as SinceRow[];
    if (!rows.length) break;
    await batchChanges(async () => {
      for (const r of rows) {
        if ((r.status === 'visible' || r.status === 'approved') && r.name && !r.mine) {
          await conn.runAsync(
            'INSERT OR REPLACE INTO community_sites (id, name, region, cc, lat, lon, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            r.id,
            r.name,
            r.region,
            r.cc,
            r.lat,
            r.lon,
            r.status,
            r.updated_at,
          );
          added++;
        } else {
          const res = await conn.runAsync('DELETE FROM community_sites WHERE id = ?', r.id);
          removed += res.changes;
        }
      }
      notifyDataChanged();
    });
    const next = rows[rows.length - 1].updated_at;
    if (rows.length < 2000 || next === since) {
      since = next;
      break;
    }
    since = next;
  }
  if (since) await setMeta('communitySince', since);
  if (added || removed) diag('COMMUNITY', `Downloaded: ${added} sites, ${removed} removed`);
}

const hashOf = (s: { name: string; region: string | null; country: string | null; lat: number; lon: number }) =>
  JSON.stringify([s.name.trim(), s.region?.trim() ?? '', s.country ?? '', s.lat.toFixed(5), s.lon.toFixed(5)]);

const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;

/** Sends my shared sites (new or changed) and withdraws the ones I stopped sharing or deleted. */
async function publishMine(): Promise<void> {
  const c = cloud();
  if (!c || !(await c.auth.getSession()).data.session) return;
  const conn = await getDb();

  for (const { community_key } of await conn.getAllAsync<{ community_key: string }>('SELECT community_key FROM community_unpublish')) {
    const { error } = await c.rpc('unpublish_community_site', { p_key: community_key });
    if (error) throw new Error(error.message);
    await conn.runAsync('DELETE FROM community_unpublish WHERE community_key = ?', community_key);
  }

  const stopped = await conn.getAllAsync<{ id: number; community_key: string }>(
    'SELECT id, community_key FROM sites WHERE community_id IS NOT NULL AND (share IS NOT 1 OR lat IS NULL OR lon IS NULL)',
  );
  for (const s of stopped) {
    const { error } = await c.rpc('unpublish_community_site', { p_key: s.community_key });
    if (error) throw new Error(error.message);
    await conn.runAsync('UPDATE sites SET community_id = NULL, community_hash = NULL WHERE id = ?', s.id);
  }

  const rows = await conn.getAllAsync<{ id: number; name: string; region: string | null; country: string | null; lat: number; lon: number; community_key: string | null; community_hash: string | null }>(
    'SELECT id, name, region, country, lat, lon, community_key, community_hash FROM sites WHERE share = 1 AND catalog_id IS NULL AND lat IS NOT NULL AND lon IS NOT NULL',
  );
  let sent = 0;
  for (const s of rows) {
    const hash = hashOf(s);
    if (hash === s.community_hash) continue;
    const key = s.community_key ?? newKey();
    if (communityProblem(s)) {
      await conn.runAsync('UPDATE sites SET community_key = ?, community_hash = ? WHERE id = ?', key, hash, s.id);
      continue;
    }
    const { data, error } = await c.rpc('publish_community_site', {
      p_key: key,
      p_name: s.name,
      p_region: s.region,
      p_cc: s.country && /^[A-Za-z]{2}$/.test(s.country) ? s.country : null,
      p_lat: s.lat,
      p_lon: s.lon,
    });
    if (error) {
      diag('COMMUNITY', `Not shared "${s.name}": ${error.message}`);
      // Limits and blocks stop this round; a rejected site waits until it is edited.
      if (/limit_|blocked|not_signed_in/.test(error.message)) {
        await setMeta('communityError', error.message);
        break;
      }
      await conn.runAsync('UPDATE sites SET community_key = ?, community_hash = ? WHERE id = ?', key, hash, s.id);
      continue;
    }
    await conn.runAsync('UPDATE sites SET community_key = ?, community_id = ?, community_hash = ? WHERE id = ?', key, data as string, hash, s.id);
    sent++;
  }
  if (sent) {
    diag('COMMUNITY', `Shared: ${sent} sites`);
    await setMeta('communityError', null);
  }
}

/** Shares all my own sites with GPS that I have not decided about yet. Returns how many. */
export async function shareAllMine(): Promise<number> {
  const conn = await getDb();
  const res = await conn.runAsync('UPDATE sites SET share = 1 WHERE share IS NULL AND catalog_id IS NULL AND lat IS NOT NULL AND lon IS NOT NULL');
  notifyDataChanged();
  syncCommunity({ force: true });
  return res.changes;
}

export type CommunityStats = { shared: number; undecided: number; known: number; error: string | null };

export async function communityStats(): Promise<CommunityStats> {
  const conn = await getDb();
  const one = async (sql: string) => (await conn.getFirstAsync<{ n: number }>(sql))?.n ?? 0;
  return {
    shared: await one('SELECT COUNT(*) AS n FROM sites WHERE share = 1 AND catalog_id IS NULL AND lat IS NOT NULL'),
    undecided: await one('SELECT COUNT(*) AS n FROM sites WHERE share IS NULL AND catalog_id IS NULL AND lat IS NOT NULL'),
    known: await one('SELECT COUNT(*) AS n FROM community_sites'),
    error: await getMeta('communityError'),
  };
}

/** Server error codes in words. */
export function communityErrorText(code: string): string {
  if (code.includes('limit_day')) return tr('Dzienny limit nowych miejsc (30) wyczerpany. Reszta pójdzie jutro.');
  if (code.includes('limit_total')) return tr('Osiągnięto limit 500 udostępnionych miejsc na konto.');
  if (code.includes('blocked')) return tr('Kilka Twoich miejsc zostało ukrytych po zgłoszeniach, więc udostępnianie jest wstrzymane.');
  if (code.includes('own_site')) return tr('To Twoje miejsce.');
  if (code.includes('not_signed_in')) return tr('Zaloguj się przez Google.');
  if (code.includes('not_admin')) return tr('Tylko dla moderatora.');
  return code;
}

async function signedIn() {
  const c = cloud();
  if (!c) throw new Error(tr('Chmura nie jest skonfigurowana.'));
  // Lazy import: groups pulls in Google sign-in.
  const { groupSession } = await import('./groups');
  await groupSession();
  return c;
}

/** Reports a site as junk; it disappears from this phone at once. Returns the number of reports. */
export async function reportCommunitySite(id: string, reason: string): Promise<number> {
  const c = await signedIn();
  const { data, error } = await c.rpc('report_community_site', { p_id: id, p_reason: reason });
  if (error) throw new Error(communityErrorText(error.message));
  const conn = await getDb();
  await conn.runAsync('DELETE FROM community_sites WHERE id = ?', id);
  listCache = null;
  notifyDataChanged();
  return Number(data);
}

/** True if I am a moderator (signed in, no prompt). */
export async function isCommunityAdmin(): Promise<boolean> {
  const c = cloud();
  if (!c || !(await c.auth.getSession()).data.session) return false;
  const { data, error } = await c.rpc('is_admin');
  return !error && data === true;
}

export type ModerationItem = {
  id: string;
  name: string;
  region: string | null;
  cc: string | null;
  lat: number;
  lon: number;
  status: string;
  reports: number;
  reasons: string | null;
  ownerName: string | null;
  ownerHidden: number;
  createdAt: string;
};

export async function listModeration(): Promise<ModerationItem[]> {
  const c = await signedIn();
  const { data, error } = await c.rpc('community_moderation');
  if (error) throw new Error(communityErrorText(error.message));
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    region: (r.region as string | null) ?? null,
    cc: (r.cc as string | null) ?? null,
    lat: r.lat as number,
    lon: r.lon as number,
    status: r.status as string,
    reports: Number(r.reports),
    reasons: (r.reasons as string | null) ?? null,
    ownerName: (r.owner_name as string | null) ?? null,
    ownerHidden: Number(r.owner_hidden),
    createdAt: r.created_at as string,
  }));
}

export async function moderateCommunitySite(id: string, status: 'approved' | 'visible' | 'hidden' | 'removed'): Promise<void> {
  const c = await signedIn();
  const { error } = await c.rpc('moderate_community_site', { p_id: id, p_status: status });
  if (error) throw new Error(communityErrorText(error.message));
  syncCommunity({ force: true });
}
