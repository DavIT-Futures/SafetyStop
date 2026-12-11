import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { adoptCommunitySite, CommunitySite, listCommunitySites, syncCommunity } from '@/cloud/community';
import { askReport, CHOICE_ICON, choiceMeta } from '@/components/SiteChoiceRow';
import { countOptions, FilterBar, FilterDef } from '@/components/FilterBar';
import { SiteMap, SiteMapHandle } from '@/components/SiteMap';
import { Button, Empty, Segmented } from '@/components/ui';
import { allCatalogSites, catalogById, catalogInfo, CatalogSite, countryName, nearestCatalog, normalizeName, searchCatalog, sourceLabel, typeLabel } from '@/data/catalog';
import { suggestFromName } from '@/data/suggest';
import { searchWeb, WEB_ATTRIBUTION, WebPlace } from '@/data/web';
import { assignDiveSite } from '@/components/assignSite';
import { adoptCatalogSite, getDive, getMeta, listDivePoints, listSites, setMeta, Site, statsDives, tripSiteIds } from '@/db/database';
import { useQuery } from '@/db/store';
import { distanceKm } from '@/dive/analysis';
import { gpsCountry, regionCountry } from '@/dive/place';
import { flag, latestTripDives } from '@/dive/stats';
import { formatDate } from '@/dive/summary';
import { formatDistance, getPosition, Position } from '@/location';
import { colors, space } from '@/theme';

import { HelpIcon } from '@/components/HelpIcon';
import { tr } from '@/i18n';

type ListItem =
  | { kind: 'mine'; key: string; site: Site; km: number | null }
  | { kind: 'header'; key: string; title: string }
  | { kind: 'catalog'; key: string; entry: CatalogSite; km: number | null }
  | { kind: 'community'; key: string; entry: CommunitySite; km: number | null }
  | { kind: 'none'; key: string; text: string }
  | { kind: 'searchAll'; key: string; query: string }
  | { kind: 'searchWeb'; key: string; query: string }
  | { kind: 'web'; key: string; entry: WebPlace; km: number | null };

type WebState = { query: string; loading: boolean; results: WebPlace[]; error: string | null };

type Scope = 'mine' | 'all';

/** Genitive after „z N”: 1 miejsca, 2–4 miejsc, 5+ miejsc. */
const SITE_NOUN = (): [string, string, string] => [tr('miejsca'), tr('miejsc'), tr('miejsc')];

/** How many catalog sites of one country the list shows. */
const COUNTRY_LIMIT = 200;

/** Country of my site: its code or region, else its GPS. */
function siteCountry(s: Site): string | null {
  return regionCountry(s.region, s.country) ?? (s.lat !== null && s.lon !== null ? gpsCountry(s.lat, s.lon) : null);
}

/**
 * The Miejsca screen: my sites and the world, as a list or a map, with filters.
 * With pickFor it chooses the site of that dive: tapping a place assigns it
 * (world and users' sites are added to mine first) and goes back to the dive.
 */
export function SitesBrowser({ pickFor, initialQuery }: { pickFor?: number; initialQuery?: string }) {
  const picking = pickFor !== undefined;
  const sites = useQuery(listSites);
  const dive = useQuery(() => (pickFor !== undefined ? getDive(pickFor) : Promise.resolve(null)), [pickFor]);
  const divePoints = useQuery(listDivePoints);
  const community = useQuery(listCommunitySites);
  const [position, setPosition] = useState<Position | null>(null);
  const [mode, setMode] = useState<'list' | 'map'>('list');
  const [scope, setScopeState] = useState<Scope>('mine');
  const [query, setQuery] = useState(initialQuery ?? '');
  const deferredQuery = useDeferredValue(query);
  const [focus, setFocus] = useState<{ lat: number; lon: number; zoom: number } | null>(null);
  const map = useRef<SiteMapHandle>(null);
  const [web, setWeb] = useState<WebState | null>(null);
  const [filter, setFilter] = useState<Record<string, string | undefined>>({});

  // Choosing for a dive: distances count from the dive's own GPS when it has one, else from me.
  const d = dive.data;
  const divePos = d && d.lat !== null && d.lon !== null ? { lat: d.lat, lon: d.lon } : null;
  const here = (picking ? divePos : null) ?? position;
  const [busy, setBusy] = useState(false);
  const pick = async (getSite: () => Promise<Pick<Site, 'id' | 'name' | 'lat' | 'lon'> | null>) => {
    if (!d || busy) return;
    setBusy(true);
    try {
      await assignDiveSite(d, await getSite());
    } finally {
      setBusy(false);
    }
  };
  const pickMine = (site: Site) => pick(async () => site);
  const pickPlace = (entry: { name: string; lat: number; lon: number }, adoptIt: () => Promise<number>) => pick(async () => ({ id: await adoptIt(), name: entry.name, lat: entry.lat, lon: entry.lon }));
  const pickCatalog = (id: string) => {
    const entry = catalogById(id);
    if (entry) pickPlace(entry, () => adoptCatalogSite(entry));
  };
  const pickCommunity = (id: string) => {
    const entry = community.data?.find((c) => c.id === id);
    if (entry) pickPlace(entry, () => adoptCommunitySite(entry));
  };
  const newSite = () => router.push({ pathname: '/site-edit', params: picking ? { diveId: String(pickFor), name: query.trim() } : {} });

  // Online search on demand: places outside the dive-site databases (Photon / OpenStreetMap).
  const runWebSearch = (q: string) => {
    setWeb({ query: q, loading: true, results: [], error: null });
    searchWeb(q, here)
      .then((results) => setWeb((w) => (w?.query === q ? { ...w, loading: false, results } : w)))
      .catch((e: Error) => setWeb((w) => (w?.query === q ? { ...w, loading: false, error: e.message } : w)));
  };

  const adoptWeb = async (p: WebPlace) => {
    await adoptCatalogSite(p);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(tr('Dodano do moich miejsc'), p.name);
  };

  useEffect(() => {
    getPosition().then(setPosition);
    syncCommunity();
    getMeta('sitesScope')
      .then((v) => v === 'all' && setScopeState('all'))
      .catch(() => {});
  }, []);

  // Centre on the last known fix at once, then refresh it so the blue dot follows me.
  const locateMe = () => {
    if (position) map.current?.centerOn(position.lat, position.lon, 13);
    getPosition({ fresh: true }).then((p) => {
      if (!p) return;
      setPosition(p);
      map.current?.centerOn(p.lat, p.lon, 13);
    });
  };

  const setScope = (v: Scope) => {
    setScopeState(v);
    Haptics.selectionAsync().catch(() => {});
    setMeta('sitesScope', v).catch(() => {});
  };

  const points = useMemo(
    () => (divePoints.data ?? []).map((d) => ({ id: d.id, lat: d.lat, lon: d.lon, label: tr('Nurkowanie {date} (bez miejsca)', { date: formatDate(d.datetime) }) })),
    [divePoints.data],
  );

  const adopt = async (id: string) => {
    const entry = catalogById(id);
    if (!entry) return;
    await adoptCatalogSite(entry);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(tr('Dodano do moich miejsc'), entry.name);
  };

  const adoptCommunity = async (id: string) => {
    const entry = community.data?.find((c) => c.id === id);
    if (!entry) return;
    await adoptCommunitySite(entry);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(tr('Dodano do moich miejsc'), entry.name);
  };

  const showOnMap = (lat: number, lon: number) => {
    setFocus({ lat, lon, zoom: 13 });
    setMode('map');
  };

  // Filters: country for both lists; „Stan” for my sites, the kind of site (wreck, reef…) for the world catalog.
  const catalogCountries = useMemo(() => (scope === 'all' ? countOptions(allCatalogSites(), (c) => (c.cc ? { key: c.cc, label: `${flag(c.cc)} ${countryName(c.cc) ?? c.cc}` } : null)) : []), [scope]);
  const catalogTypes = useMemo(
    () => (scope === 'all' ? countOptions(allCatalogSites().filter((c) => !filter.country || c.cc === filter.country), (c) => (c.type ? { key: c.type, label: typeLabel(c.type) ?? c.type } : null)) : []),
    [scope, filter.country],
  );
  // „Obecny wyjazd”: sites of the latest trip (dive days with gaps of at most 3 days, ending at the newest dive).
  const allDives = useQuery(statsDives);
  const tripSites = useMemo(() => new Set(latestTripDives(allDives.data ?? []).map((x) => x.siteId).filter((x): x is number => x !== null)), [allDives.data]);
  const tripFilter = useMemo(
    (): FilterDef => ({ key: 'trip', label: tr('Wyjazd'), icon: 'airplane-outline', options: tripSites.size ? [{ key: 'current', label: tr('Obecny wyjazd'), count: tripSites.size }] : [], total: sites.data?.length ?? 0, always: true }),
    [tripSites, sites.data],
  );
  const filters = useMemo((): FilterDef[] => {
    const mine = sites.data ?? [];
    if (scope === 'all') {
      return [
        tripFilter,
        { key: 'country', label: tr('Kraj'), icon: 'flag-outline', options: catalogCountries, total: catalogInfo().count },
        { key: 'type', label: tr('Rodzaj'), icon: 'shapes-outline', options: catalogTypes, total: catalogTypes.reduce((n, o) => n + o.count, 0) },
      ];
    }
    return [
      tripFilter,
      {
        key: 'country',
        label: tr('Kraj'),
        icon: 'flag-outline',
        options: countOptions(mine, (x) => {
          const cc = siteCountry(x);
          return cc ? { key: cc, label: `${flag(cc)} ${countryName(cc) ?? cc}` } : null;
        }),
        total: mine.length,
      },
      {
        key: 'state',
        label: tr('Stan'),
        icon: 'options-outline',
        options: [
          { key: 'dives', label: tr('Z moimi nurkowaniami'), count: mine.filter((x) => x.diveCount > 0).length },
          { key: 'nodives', label: tr('Bez nurkowań'), count: mine.filter((x) => x.diveCount === 0).length },
          { key: 'nogps', label: tr('Bez GPS'), count: mine.filter((x) => x.lat === null).length },
        ].filter((o) => o.count > 0),
        total: mine.length,
      },
    ];
  }, [scope, sites.data, catalogCountries, catalogTypes, tripFilter]);
  const changeScope = (v: Scope) => {
    // The second filter differs between the lists; the country stays.
    setFilter((f) => ({ country: f.country, trip: f.trip }));
    setScope(v);
  };
  const mySitesShown = useMemo(() => {
    const all = sites.data ?? [];
    return all.filter((x) => {
      if (filter.trip && !tripSites.has(x.id)) return false;
      if (filter.country && siteCountry(x) !== filter.country) return false;
      if (scope === 'mine' && filter.state) {
        if (filter.state === 'dives' && x.diveCount === 0) return false;
        if (filter.state === 'nodives' && x.diveCount > 0) return false;
        if (filter.state === 'nogps' && x.lat !== null) return false;
      }
      if (scope === 'all' && filter.type && (!x.catalogId || catalogById(x.catalogId)?.type !== filter.type)) return false;
      return true;
    });
  }, [sites.data, filter, scope, tripSites]);
  const filtering = scope === 'all' ? !!(filter.country || filter.type || filter.trip) : !!(filter.country || filter.state || filter.trip);

  const items = useMemo((): ListItem[] => {
    const all = mySitesShown;
    const km = (lat: number | null, lon: number | null) => (here && lat !== null && lon !== null ? distanceKm(here, { lat, lon }) : null);
    const mineItem = (s: Site): ListItem => ({ kind: 'mine', key: `m${s.id}`, site: s, km: km(s.lat, s.lon) });
    const q = normalizeName(deferredQuery.trim());
    const found = q ? all.filter((s) => normalizeName(`${s.name} ${s.region ?? ''}`).includes(q)) : all;
    // Choosing for a dive: the nearest of my sites first.
    const mine = picking && here ? [...found].sort((a, b) => (km(a.lat, a.lon) ?? Infinity) - (km(b.lat, b.lon) ?? Infinity)) : found;

    if (scope === 'mine') {
      if (!q && filtering) return mine.length ? mine.map(mineItem) : [{ kind: 'none', key: 'n-filter', text: tr('Żadne miejsce nie pasuje do filtrów.') }];
      if (!q && picking) {
        const hint: ListItem = { kind: 'none', key: 'n-pick', text: tr('Stuknij miejsce, żeby przypisać je do tego nurkowania. Nie ma go tu? Przełącz na „Wszystkie” albo dodaj nowe przyciskiem +.') };
        return all.length ? [hint, ...mine.map(mineItem)] : [];
      }
      if (!q) {
        // Explain what "Moje" counts: every site in my logbook, not only the ones I added by hand.
        const withDives = all.filter((s) => s.diveCount > 0).length;
        const loose = divePoints.data?.length ?? 0;
        const text = [
          tr('Wszystkie miejsca w Twoim logbooku: {withDives} z nurkowaniami, {without} bez nurkowań (dodane ręcznie, z bazy świata albo od znajomych).', { withDives, without: all.length - withDives }),
          loose ? tr('{loose} nurk. z GPS nie ma przypisanego miejsca: są na mapie jako małe kropki.', { loose }) : null,
        ]
          .filter(Boolean)
          .join(' ');
        return all.length ? [{ kind: 'none', key: 'n-info', text }, ...mine.map(mineItem)] : [];
      }
      const out = mine.map(mineItem);
      if (!mine.length) out.push({ kind: 'none', key: 'n-mine', text: tr('Nie masz jeszcze takiego miejsca.') });
      out.push({ kind: 'searchAll', key: 'search-all', query: deferredQuery.trim() });
      return out;
    }

    // Only my sites were on the trip: the world and users' sites are not filtered by it.
    if (filter.trip) return mine.length ? mine.map(mineItem) : [{ kind: 'none', key: 'n-filter', text: tr('Żadne miejsce nie pasuje do filtrów.') }];
    const adopted = new Set(all.map((s) => s.catalogId).filter(Boolean));
    const own = new Set(all.map((s) => s.communityId).filter(Boolean));
    const others = (community.data ?? []).filter((c) => !adopted.has(`u:${c.id}`) && !own.has(c.id) && !filter.type && (!filter.country || c.cc === filter.country));
    const fits = (c: CatalogSite) => (!filter.country || c.cc === filter.country) && (!filter.type || c.type === filter.type);
    const communityItem = (c: CommunitySite): Extract<ListItem, { kind: 'community' }> => ({ kind: 'community', key: `u${c.id}`, entry: c, km: km(c.lat, c.lon) });
    const out: ListItem[] = [];
    if (mine.length) {
      out.push({ kind: 'header', key: 'h-mine', title: tr('Moje miejsca ({length})', { length: mine.length }) });
      out.push(...mine.map(mineItem));
    } else if (q) {
      out.push({ kind: 'header', key: 'h-mine', title: tr('Moje miejsca ({length})', { length: 0 }) });
      out.push({ kind: 'none', key: 'n-mine', text: tr('Nie masz jeszcze takiego miejsca.') });
    }
    const users = q
      ? others.filter((c) => normalizeName(`${c.name} ${c.region ?? ''}`).includes(q)).map(communityItem).slice(0, 25)
      : here
        ? others.map(communityItem).filter((c) => (c.km ?? Infinity) <= 150).sort((a, b) => (a.km ?? 0) - (b.km ?? 0)).slice(0, 30)
        : [];
    if (users.length) {
      out.push({ kind: 'header', key: 'h-users', title: tr('Od użytkowników ({length})', { length: users.length }) });
      out.push(...users);
    }
    if (q) {
      const catalog = searchCatalog(deferredQuery, { near: here, limit: filtering ? 2000 : 25 })
        .filter((m) => !adopted.has(m.item.id) && fits(m.item))
        .slice(0, 25);
      out.push({ kind: 'header', key: 'h-cat', title: tr('Baza świata ({length}{v})', { length: catalog.length, v: catalog.length === 25 ? '+' : '' }) });
      if (catalog.length) out.push(...catalog.map((m): ListItem => ({ kind: 'catalog', key: `c${m.item.id}`, entry: m.item, km: km(m.item.lat, m.item.lon) })));
      else out.push({ kind: 'none', key: 'n-cat', text: tr('Brak w bazie. Poszukaj w internecie albo dodaj własne miejsce przyciskiem +.') });
      const typed = deferredQuery.trim();
      if (web && web.query === typed) {
        const found = web.results.filter((p) => !adopted.has(p.id));
        out.push({ kind: 'header', key: 'h-web', title: web.loading ? tr('Z internetu: szukam…') : tr('Z internetu ({length})', { length: found.length }) });
        if (web.error) out.push({ kind: 'none', key: 'n-web', text: tr('Nie udało się wyszukać: {error}', { error: web.error }) });
        else if (!web.loading && !found.length) out.push({ kind: 'none', key: 'n-web', text: tr('Nic nie znaleziono. Dodaj własne miejsce przyciskiem +.') });
        out.push(...found.map((p): ListItem => ({ kind: 'web', key: `w${p.id}`, entry: p, km: km(p.lat, p.lon) })));
        if (found.length) out.push({ kind: 'none', key: 'n-web-src', text: tr('Miejsca z internetu nie są sprawdzone jako miejsca nurkowe. Źródło: {source}', { source: WEB_ATTRIBUTION }) });
      } else if (typed.length >= 2) {
        out.push({ kind: 'searchWeb', key: 'search-web', query: typed });
      }
    } else if (filter.country) {
      // A whole country from the world catalog: nearest first when I know where I am, else by name.
      const list = allCatalogSites()
        .filter((c) => fits(c) && !adopted.has(c.id))
        .map((c) => ({ c, km: km(c.lat, c.lon) }))
        .sort((a, b) => (a.km !== null && b.km !== null ? a.km - b.km : a.c.name.localeCompare(b.c.name)));
      out.push({ kind: 'header', key: 'h-country', title: tr('Baza świata ({length})', { length: list.length }) });
      if (list.length) out.push(...list.slice(0, COUNTRY_LIMIT).map(({ c, km: d }): ListItem => ({ kind: 'catalog', key: `c${c.id}`, entry: c, km: d })));
      else out.push({ kind: 'none', key: 'n-country', text: tr('Żadne miejsce nie pasuje do filtrów.') });
      if (list.length > COUNTRY_LIMIT) out.push({ kind: 'none', key: 'n-more', text: tr('Pokazuję {limit} z {length}. Wpisz nazwę, żeby zawęzić.', { limit: COUNTRY_LIMIT, length: list.length }) });
    } else if (here) {
      const near = nearestCatalog(here, filter.type ? 2000 : 30, 150)
        .filter((m) => !adopted.has(m.item.id) && fits(m.item))
        .slice(0, 30);
      out.push({ kind: 'header', key: 'h-near', title: tr('W pobliżu (baza miejsc świata)') });
      if (near.length) out.push(...near.map((m): ListItem => ({ kind: 'catalog', key: `c${m.item.id}`, entry: m.item, km: km(m.item.lat, m.item.lon) })));
      else out.push({ kind: 'none', key: 'n-near', text: tr('Brak miejsc w pobliżu. Wpisz nazwę, żeby przeszukać cały świat.') });
    } else {
      out.push({ kind: 'none', key: 'n-pos', text: tr('Wpisz nazwę, żeby przeszukać {count} miejsc na świecie.', { count: catalogInfo().count }) });
    }
    return out;
  }, [mySitesShown, divePoints.data, community.data, here?.lat, here?.lon, deferredQuery, scope, web, filter, filtering, picking]); // eslint-disable-line react-hooks/exhaustive-deps

  // „Pokazano X z Y”: rows that are places (not headers or hints); in „Wszystkie” out of my sites, users' sites and the world database.
  // Hints at the top whenever I choose a site for a dive (until I type my own search): from the dive's name
  // (a country word narrows it, the other words match site names), near its GPS, and from the same trip.
  // Only hints, nothing is saved until tapped.
  const trip = useQuery(() => (picking && d?.datetime ? tripSiteIds(d.datetime, d.id) : Promise.resolve([] as number[])), [picking, d?.id, d?.datetime]);
  const hintItems = useMemo((): ListItem[] => {
    if (!picking || !d) return [];
    const typed = deferredQuery.trim();
    if (typed && typed !== (initialQuery ?? '').trim()) return [];
    const mine = sites.data ?? [];
    const seenSite = new Set<number>(d.siteId ? [d.siteId] : []);
    const seenCatalog = new Set<string>();
    const current = d.siteId ? mine.find((x) => x.id === d.siteId) : undefined;
    if (current?.catalogId) seenCatalog.add(current.catalogId);
    if (current?.communityId) seenCatalog.add(`u:${current.communityId}`);
    const mineRow = (x: Site, key: string, km: number | null = null): ListItem | null => {
      if (seenSite.has(x.id)) return null;
      seenSite.add(x.id);
      if (x.catalogId) seenCatalog.add(x.catalogId);
      if (x.communityId) seenCatalog.add(`u:${x.communityId}`);
      return { kind: 'mine', key, site: x, km };
    };
    const catalogRow = (e: CatalogSite, key: string, km: number | null = null): ListItem | null => {
      if (seenCatalog.has(e.id)) return null;
      seenCatalog.add(e.id);
      return { kind: 'catalog', key, entry: e, km };
    };
    const communityRow = (e: CommunitySite, key: string, km: number | null = null): ListItem | null => {
      if (seenCatalog.has(`u:${e.id}`)) return null;
      seenCatalog.add(`u:${e.id}`);
      return { kind: 'community', key, entry: e, km };
    };
    // One list: the icon of each row says where it comes from (mine, world database, other users).
    const out: ListItem[] = [];
    const group = (rows: (ListItem | null)[]) => out.push(...rows.filter((r): r is ListItem => r !== null).slice(0, 5));

    const name = (d.siteName ?? d.notes?.split('\n')[0] ?? '').trim();
    if (name.length >= 3) {
      const r = suggestFromName(name, [d.siteRegion, d.siteCountry].filter(Boolean).join(' '), mine, siteCountry, { skipSiteId: d.siteId, limit: 8, community: community.data ?? [] });
      group(r.items.map((i) => (i.kind === 'mine' ? mineRow(i.site, `s${i.key}`) : i.kind === 'community' ? communityRow(i.entry, `s${i.key}`) : catalogRow(i.entry, `s${i.key}`))));
    }

    const gps = divePos ?? (d.siteLat !== null && d.siteLon !== null ? { lat: d.siteLat, lon: d.siteLon } : null);
    if (gps) {
      const near = [
        ...mine.filter((x) => x.lat !== null && x.lon !== null).map((x) => ({ x, km: distanceKm(gps, { lat: x.lat!, lon: x.lon! }) })).filter((m) => m.km <= 10).sort((a, b) => a.km - b.km).map((m) => ({ km: m.km, row: () => mineRow(m.x, `sgm${m.x.id}`, m.km) })),
        ...(community.data ?? []).map((c) => ({ c, km: distanceKm(gps, { lat: c.lat, lon: c.lon }) })).filter((m) => m.km <= 15).map((m) => ({ km: m.km, row: () => communityRow(m.c, `sgu${m.c.id}`, m.km) })),
        ...nearestCatalog(gps, 8, 15).map((m) => ({ km: m.km, row: () => catalogRow(m.item, `sgc${m.item.id}`, m.km) })),
      ].sort((a, b) => a.km - b.km);
      group(near.map((n) => n.row()));
    }

    const byId = new Map(mine.map((x) => [x.id, x]));
    group((trip.data ?? []).map((id) => byId.get(id)).filter((x): x is Site => !!x).map((x) => mineRow(x, `st${x.id}`)));

    out.splice(10);
    out.unshift({ kind: 'header', key: 'h-hint', title: tr('Podpowiedzi') });
    if (out.length === 1) {
      out.push({
        kind: 'none',
        key: 'n-hint-none',
        text: name.length >= 3 ? tr('Nic nie pasuje do „{name}”, a nurkowanie nie ma GPS ani innych nurkowań z wyjazdu. Wpisz nazwę miejsca w wyszukiwarce.', { name }) : tr('Nurkowanie nie ma nazwy, GPS ani innych nurkowań z wyjazdu. Wpisz nazwę miejsca w wyszukiwarce.'),
      });
    }
    out.push({ kind: 'header', key: 'h-hint-end', title: scope === 'mine' ? tr('Moje miejsca') : tr('Wszystkie miejsca') });
    return out;
  }, [picking, d, sites.data, community.data, deferredQuery, initialQuery, scope, trip.data, divePos?.lat, divePos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const shownCount = items.filter((i) => i.kind === 'mine' || i.kind === 'catalog' || i.kind === 'community' || i.kind === 'web').length;
  const allCount = (sites.data?.length ?? 0) + (community.data?.length ?? 0) + catalogInfo().count;

  const scopeBar = (
    <View style={styles.bars}>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'list', label: tr('Lista'), icon: 'list' },
          { value: 'map', label: tr('Mapa'), icon: 'map' },
        ]}
      />
      <Segmented
        value={scope}
        onChange={changeScope}
        options={[
          { value: 'mine', label: tr('Moje ({n})', { n: sites.data?.length ?? 0 }), icon: 'bookmark' },
          { value: 'all', label: tr('Wszystkie'), icon: 'globe-outline' },
        ]}
      />
    </View>
  );

  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <View style={styles.headerRight}>
            {mode === 'map' ? (
              <Pressable onPress={locateMe} hitSlop={12} accessibilityLabel={tr('Moja pozycja')}>
                <Ionicons name="locate" size={24} color={colors.accent} />
              </Pressable>
            ) : null}
            {picking ? null : (
              <Pressable onPress={() => router.push('/groups')} hitSlop={12} accessibilityLabel={tr('Grupy znajomych')}>
                <Ionicons name="people-outline" size={24} color={colors.accent} />
              </Pressable>
            )}
            <Pressable onPress={newSite} hitSlop={12} accessibilityLabel={tr('Nowe miejsce')}>
              <Ionicons name="add" size={26} color={colors.accent} />
            </Pressable>
            <HelpIcon topic={picking ? 'gps' : 'sites'} size={22} />
          </View>
        ),
      }}
    />
  );

  if (mode === 'map') {
    return (
      <>
        {header}
        <View style={styles.mapScope}>
          {scopeBar}
          {scope === 'mine' ? <FilterBar filters={filters} value={filter} onChange={setFilter} shown={mySitesShown.length} total={sites.data?.length ?? 0} noun={SITE_NOUN()} /> : null}
        </View>
        <SiteMap
          ref={map}
          catalog={scope === 'all'}
          community={scope === 'all' ? community.data : undefined}
          onAdoptCommunity={picking ? pickCommunity : adoptCommunity}
          onReport={(id) => {
            const e = community.data?.find((c) => c.id === id);
            if (e) askReport(e.id, e.name);
          }}
          mySites={mySitesShown}
          divePoints={points}
          me={position}
          initial={focus ?? (here ? { lat: here.lat, lon: here.lon, zoom: picking && divePos ? 11 : 9 } : null)}
          chooseSite={picking}
          onAdopt={picking ? pickCatalog : adopt}
          onOpenSite={(id) => {
            const site = sites.data?.find((x) => x.id === id);
            if (picking && site) pickMine(site);
            else router.push({ pathname: '/site-edit', params: { id: String(id) } });
          }}
          onOpenDive={(id) => router.push({ pathname: '/dive/[id]', params: { id: String(id) } })}
        />
      </>
    );
  }

  return (
    <>
      {header}
      <View style={styles.screen}>
        <View style={styles.listScope}>{scopeBar}</View>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={scope === 'mine' ? tr('Szukaj w moich miejscach…') : tr('Szukaj: Manta Point, Malediwy…')}
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.filters}>
          <FilterBar filters={filters} value={filter} onChange={setFilter} shown={shownCount} total={scope === 'mine' ? (sites.data?.length ?? 0) : allCount} noun={SITE_NOUN()} />
        </View>
        <FlatList
          style={styles.screen}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={hintItems.length ? [...hintItems, ...items] : items}
          keyExtractor={(i) => i.key}
          ListHeaderComponent={
            picking && d?.siteId ? (
              <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => pick(async () => null)}>
                <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
                <Text style={[styles.name, { color: colors.muted }]}>{tr('Usuń miejsce z nurkowania')}</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            sites.loading ? undefined : (
              <Empty
                icon="location-outline"
                title={tr('Brak zapisanych miejsc')}
                text={tr('Dodaj własne miejsce z GPS z łodzi albo znajdź je w bazie miejsc świata.')}
              >
                <View style={styles.emptyButtons}>
                  <Button title={tr('Dodaj miejsce')} icon="add" onPress={newSite} />
                  <Button title={tr('Przeglądaj bazę świata')} icon="globe-outline" variant="secondary" onPress={() => changeScope('all')} />
                </View>
              </Empty>
            )
          }
          ListFooterComponent={
            <Text style={styles.footer}>{tr('Baza miejsc świata: {count} miejsc · © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Wikidata (CC0) · {generated}', { count: catalogInfo().count, generated: catalogInfo().generated })}</Text>
          }
          renderItem={({ item }) => {
            if (item.kind === 'header') return <Text style={styles.section}>{item.title}</Text>;
            if (item.kind === 'none') return <Text style={styles.none}>{item.text}</Text>;
            if (item.kind === 'searchAll') {
              return (
                <Pressable style={({ pressed }) => [styles.searchAll, pressed && { opacity: 0.7 }]} onPress={() => changeScope('all')}>
                  <Ionicons name="globe-outline" size={20} color={colors.accent} />
                  <Text style={styles.searchAllText}>{tr('Szukaj „{query}” w bazie miejsc świata', { query: item.query })}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.accent} />
                </Pressable>
              );
            }
            if (item.kind === 'searchWeb') {
              return (
                <Pressable style={({ pressed }) => [styles.searchAll, pressed && { opacity: 0.7 }]} onPress={() => runWebSearch(item.query)}>
                  <Ionicons name={CHOICE_ICON.web.name} size={20} color={colors.accent} />
                  <Text style={styles.searchAllText}>{tr('Szukaj „{query}” w internecie (OpenStreetMap)', { query: item.query })}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.accent} />
                </Pressable>
              );
            }
            if (item.kind === 'web') {
              const e = item.entry;
              return (
                <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => (picking ? pickPlace(e, () => adoptCatalogSite(e)) : showOnMap(e.lat, e.lon))}>
                  <Ionicons name={CHOICE_ICON.web.name} size={22} color={CHOICE_ICON.web.color} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{e.name}</Text>
                    <Text style={styles.meta}>
                      {[tr('z internetu'), e.area, e.country, e.what, item.km !== null ? formatDistance(item.km) : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {picking ? (
                    <PickMark />
                  ) : (
                    <Pressable onPress={() => adoptWeb(e)} hitSlop={10} style={styles.addBtn}>
                      <Ionicons name="add" size={20} color={colors.onAccent} />
                    </Pressable>
                  )}
                </Pressable>
              );
            }
            if (item.kind === 'community') {
              const e = item.entry;
              return (
                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                  onPress={() => (picking ? pickCommunity(e.id) : showOnMap(e.lat, e.lon))}
                  onLongPress={() => askReport(e.id, e.name)}
                >
                  <Ionicons name={CHOICE_ICON.community.name} size={22} color={CHOICE_ICON.community.color} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{e.name}</Text>
                    <Text style={styles.meta}>{choiceMeta(item)}</Text>
                  </View>
                  {picking ? (
                    <PickMark />
                  ) : (
                    <Pressable onPress={() => adoptCommunity(e.id)} hitSlop={10} style={styles.addBtn}>
                      <Ionicons name="add" size={20} color={colors.onAccent} />
                    </Pressable>
                  )}
                </Pressable>
              );
            }
            if (item.kind === 'catalog') {
              const e = item.entry;
              return (
                <Pressable style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} onPress={() => (picking ? pickCatalog(e.id) : showOnMap(e.lat, e.lon))}>
                  <Text style={styles.flag}>{flag(e.cc)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{e.name}</Text>
                    <Text style={styles.meta}>
                      {[e.country, typeLabel(e.type), e.maxDepth ? tr('do {maxDepth} m', { maxDepth: e.maxDepth }) : null, sourceLabel(e), item.km !== null ? formatDistance(item.km) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  {picking ? (
                    <PickMark />
                  ) : (
                    <Pressable onPress={() => adopt(e.id)} hitSlop={10} style={styles.addBtn}>
                      <Ionicons name="add" size={20} color={colors.onAccent} />
                    </Pressable>
                  )}
                </Pressable>
              );
            }
            return (
              <Pressable
                style={({ pressed }) => [styles.row, picking && item.site.id === d?.siteId && styles.selected, pressed && { opacity: 0.7 }]}
                onPress={() => (picking ? pickMine(item.site) : router.push({ pathname: '/site-edit', params: { id: String(item.site.id) } }))}
              >
                <Ionicons name="location" size={22} color={item.site.lat !== null ? colors.accent : colors.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.site.name}</Text>
                  <Text style={styles.meta}>
                    {[
                      item.site.lat === null ? tr('brak GPS') : null,
                      item.site.region,
                      tr('{n} nurk.', { n: item.site.diveCount }),
                      item.site.lastDive ? tr('ostatnio {date}', { date: formatDate(item.site.lastDive) }) : null,
                      item.km !== null ? formatDistance(item.km) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {picking ? <PickMark selected={item.site.id === d?.siteId} /> : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
              </Pressable>
            );
          }}
        />
      </View>
    </>
  );
}

/** Choosing for a dive: the whole row picks; this shows it (filled when it is the dive's site now). */
function PickMark({ selected }: { selected?: boolean }) {
  return <Ionicons name={selected ? 'checkmark-circle' : 'radio-button-off'} size={24} color={selected ? colors.accent : colors.muted} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.l, paddingBottom: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
    marginBottom: space.s,
  },
  selected: { borderColor: colors.accent },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    marginHorizontal: space.l,
    marginTop: space.s,
    marginBottom: space.s,
    paddingHorizontal: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.m, marginBottom: space.s, textTransform: 'uppercase' },
  none: { color: colors.muted, fontSize: 14, marginBottom: space.s },
  flag: { fontSize: 22, width: 26, textAlign: 'center' },
  addBtn: { backgroundColor: colors.accent, borderRadius: 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  footer: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: space.l, opacity: 0.7 },
  bars: { gap: space.s },
  filters: { paddingHorizontal: space.l, paddingBottom: space.s },
  listScope: { paddingHorizontal: space.l, paddingTop: space.s },
  mapScope: { paddingHorizontal: space.l, paddingVertical: space.s, backgroundColor: colors.background, gap: space.s },
  emptyButtons: { gap: space.s, alignSelf: 'stretch' },
  searchAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    padding: space.m,
    marginTop: space.s,
  },
  searchAllText: { flex: 1, color: colors.accent, fontSize: 15, fontWeight: '600' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.l, paddingHorizontal: space.l },
});
