import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { ComponentType, Ref, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

import { DiveCloudSteps } from '@/components/DiveCloudSteps';
import { Button } from '@/components/ui';
import { listClockDives, listDevices } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { applyDiveCloudPlan, applyTripOffsets, tripOffsets } from '@/import/apply';
import { DiveCloudDive, formatOffset } from '@/import/divecloud';
import { diveKey as key, isFile, mergeFound, planDiveCloud } from '@/import/divecloudPlan';
import {
  candidateLinks,
  CloudFile,
  DIVECLOUD_START,
  diveFromPage,
  divesFromJson,
  fileInfo,
  HOOK_JS,
  isDownloadUrl,
  jsonShape,
  linksInHtml,
  SCAN_JS,
} from '@/import/divecloudSync';
import { isZxu, parseZxu, ZxuDive } from '@/import/zxu';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

type WebViewHandle = { injectJavaScript: (js: string) => void; goBack: () => void };
type WebViewProps = {
  ref?: Ref<WebViewHandle>;
  source: { uri: string };
  style?: object;
  injectedJavaScriptBeforeContentLoaded?: string;
  injectedJavaScript?: string;
  onMessage?: (e: { nativeEvent: { data: string } }) => void;
  onLoadStart?: () => void;
  onShouldStartLoadWithRequest?: (e: { url: string; isTopFrame?: boolean }) => boolean;
  onLoadEnd?: () => void;
  onNavigationStateChange?: (e: { url: string; loading?: boolean }) => void;
  sharedCookiesEnabled?: boolean;
  thirdPartyCookiesEnabled?: boolean;
  setSupportMultipleWindows?: boolean;
};
const WebView = RNWebView as unknown as ComponentType<WebViewProps>;

const MAX_FETCH = 600;
/** DiveCloud login kept on this phone (Android keystore), filled in next time. */
const LOGIN_KEY = 'divecloud.login';
const isLoginUrl = (url: string) => /login|sign.?in|sign.?up|register|forgot|password/i.test(url);
/** Files downloaded at the same time (and pages read while browsing): fast, but polite to the site. */
const FILES_AT_ONCE = 6;
const PAGES_AT_ONCE = 4;

/** Logs into DiveCloud in an in-app browser and imports every DiverLog+ dive at once. */
export default function DiveCloudScreen() {
  const web = useRef<WebViewHandle>(null);
  const clock = useQuery(listClockDives);
  const [found, setFound] = useState<Map<string, DiveCloudDive>>(new Map());
  const [loading, setLoading] = useState(true);
  const [crawl, setCrawl] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const known = useRef(new Set<string>());
  const fetched = useRef(new Set<string>());
  const queue = useRef<string[]>([]);
  const shapes = useRef(new Set<string>());
  const devices = useQuery(listDevices);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [fileRun, setFileRun] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [needForm, setNeedForm] = useState(false);
  /** Any DiveCloud page other than login / sign-up means the user is logged in. */
  const [loggedIn, setLoggedIn] = useState(false);
  const [showSite, setShowSite] = useState(false);
  const [help, setHelp] = useState(false);
  const [saved, setSaved] = useState<{ email: string; password: string } | null>(() => {
    try {
      const v = SecureStore.getItem(LOGIN_KEY);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  });
  const typed = useRef<{ email: string; password: string } | null>(null);
  const autoLogin = useRef(false);
  const autoStarted = useRef(false);
  const url = useRef('');
  const fileQueue = useRef<CloudFile[]>([]);
  const inflight = useRef(0);
  const pendingAdd = useRef<DiveCloudDive[]>([]);
  const firstError = useRef<string | null>(null);
  /** One button: download everything, then save on its own. */
  const auto = useRef(false);
  const [finished, setFinished] = useState(0);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const texts = useRef(new Map<string, string>());

  // Files per computer (serial in the file name); all are downloaded, the plan decides what they are.
  const mine = files;
  const serialCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of files) {
      const s = fileInfo(f.name).serial ?? '?';
      m.set(s, (m.get(s) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [files]);

  const startFiles = (list: CloudFile[] = mine) => {
    fileQueue.current = [];
    setNeedForm(false);
    setFileRun({ done: 0, total: list.length, failed: 0 });
    const items = list.map((f) => ({ name: f.name, fpath: f.fpath ?? '', manual: f.manual }));
    // The page adds any file rows it shows now and answers with zxuStart (the full list) or zxuNone.
    web.current?.injectJavaScript(`window.__ssStartAll && window.__ssStartAll(${JSON.stringify(items)}, ${FILES_AT_ONCE}); true;`);
  };
  const resumeFiles = () => startFiles(fileQueue.current.length ? fileQueue.current : mine);

  // Dives arrive one by one; the list (and the plan computed from it) is updated once a second, not per file.
  const flush = useCallback(() => {
    flushTimer.current = null;
    const dives = pendingAdd.current;
    pendingAdd.current = [];
    if (!dives.length) return;
    setFound((prev) => {
      const next = new Map(prev);
      mergeFound(next, dives);
      return next;
    });
  }, []);
  const add = useCallback(
    (dives: DiveCloudDive[]) => {
      if (!dives.length) return;
      pendingAdd.current.push(...dives);
      if (!flushTimer.current) flushTimer.current = setTimeout(flush, 1000);
    },
    [flush],
  );
  useEffect(() => () => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
  }, []);

  const enqueue = (links: string[]) => {
    for (const l of links) {
      if (known.current.has(l)) continue;
      known.current.add(l);
      queue.current.push(l);
    }
  };

  const fetchNext = () => {
    while (inflight.current < PAGES_AT_ONCE && queue.current.length && fetched.current.size < MAX_FETCH) {
      const url = queue.current.shift()!;
      fetched.current.add(url);
      inflight.current++;
      web.current?.injectJavaScript(`window.__ssFetch && window.__ssFetch(${JSON.stringify(url)}); true;`);
    }
    if (inflight.current === 0) {
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flush();
      setCrawl((c) => (c ? { ...c, total: c.done } : c));
      setFinished((n) => n + 1);
      diag('DIVECLOUD', `Crawl finished: ${fetched.current.size} pages`);
      return;
    }
    setCrawl({ done: fetched.current.size - inflight.current, total: fetched.current.size + (fetched.current.size < MAX_FETCH ? queue.current.length : 0) });
  };

  const onMessage = (e: { nativeEvent: { data: string } }) => {
    let msg: { type: string; url?: string; html?: string | null; links?: string[]; body?: string; status?: number; error?: string };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'cred') {
      const c = msg as unknown as { email: string; password: string };
      typed.current = { email: c.email, password: c.password };
      return;
    }
    if (msg.type === 'files') {
      const items = (msg as unknown as { items: CloudFile[] }).items ?? [];
      const sample = (msg as unknown as { sample?: string }).sample;
      if (sample && !shapes.current.has('row')) {
        shapes.current.add('row');
        diag('DIVECLOUD', `File row sample: ${sample}`);
      }
      setFiles((prev) => {
        const names = new Set(prev.map((f) => f.name));
        return [...prev, ...items.filter((i) => i.name && !names.has(i.name))];
      });
      return;
    }
    if (msg.type === 'form' || msg.type === 'net') {
      const n = msg as unknown as { kind?: string; method?: string; url?: string; body?: string };
      diag('DIVECLOUD', `Download request learned (${n.kind ?? 'form'}): ${n.method ?? ''} ${n.url ?? ''} ${n.body ?? ''}`);
      if (needForm) setTimeout(resumeFiles, 300);
      return;
    }
    if (msg.type === 'zxuStart') {
      const items = (msg as unknown as { items: CloudFile[] }).items ?? [];
      setFiles((prev) => {
        const names = new Set(prev.map((f) => f.name));
        return [...prev, ...items.filter((i) => !names.has(i.name))];
      });
      setFileRun({ done: 0, total: items.length, failed: 0 });
      diag('DIVECLOUD', `Downloading ${items.length} dive files, ${FILES_AT_ONCE} at a time`);
      return;
    }
    if (msg.type === 'zxuNone') {
      setFileRun(null);
      if (queue.current.length) {
        diag('DIVECLOUD', `Crawl start: ${queue.current.length} links`);
        fetchNext();
      } else {
        auto.current = false;
        Alert.alert(tr('Otwórz listę nurkowań'), tr('Zaloguj się i przejdź do listy swoich nurkowań w DiveCloud, potem stuknij ponownie.'));
      }
      return;
    }
    if (msg.type === 'dlerr') {
      const d = msg as unknown as { name: string; error: string };
      firstError.current = firstError.current ?? d.error;
      diag('DIVECLOUD', `Download stopped at ${d.name}: ${d.error}`);
      return;
    }
    if (msg.type === 'zxuEnd') {
      const end = msg as unknown as { stopped: boolean; left: string[] };
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flush();
      if (end.stopped) {
        // Direct links do not work: the site's download form is needed once, then the rest continues.
        fileQueue.current = mine.filter((f) => end.left.includes(f.name));
        setFileRun(null);
        setNeedForm(true);
        diag('DIVECLOUD', `Download form needed, ${end.left.length} files left`);
        Alert.alert(tr('Pobierz jedno nurkowanie ręcznie'), tr('DiveCloud nie daje plików bezpośrednio. Przy dowolnym nurkowaniu na liście stuknij Options → Download. Aplikacja nauczy się tego i pobierze resztę sama, a potem zapisze.'));
      } else {
        setFileRun((r) => (r ? { ...r, total: r.done } : r));
        setFinished((n) => n + 1);
        diag('DIVECLOUD', 'File download finished');
      }
      return;
    }
    if (msg.type === 'zxu') {
      const z = msg as unknown as { name: string; files?: { name: string; text: string }[]; error?: string; via?: string };
      if (z.files && !z.name) {
        // A file the user downloaded by hand (intercepted): keep it, then do the rest.
        diag('DIVECLOUD', `Manual download intercepted (${z.via})`);
        if (needForm) setTimeout(resumeFiles, 300);
      }
      if (z.files) {
        const dives = z.files.filter((f) => isZxu(f.text)).flatMap((f) => {
          try {
            const d = parseZxu(f.text, z.name);
            // Some files have no serial inside: it is also in the file name ("7168_209786_….zxu").
            if (!d.serial) d.serial = fileInfo(z.name).serial ?? fileInfo(f.name.split('/').pop() ?? '').serial;
            texts.current.set(key(d), f.text);
            return [d];
          } catch (err) {
            const why = `${z.name}: file not readable (${(err as Error).message}): ${f.text.slice(0, 160).replace(/\s+/g, ' ')}`;
            firstError.current = firstError.current ?? why;
            diag('DIVECLOUD', why);
            return [];
          }
        });
        if (!z.files.some((f) => isZxu(f.text))) {
          const why = `${z.name}: no ZXU in ${z.files.length} file(s): ${(z.files[0]?.text ?? '').slice(0, 160).replace(/\s+/g, ' ')}`;
          firstError.current = firstError.current ?? why;
          diag('DIVECLOUD', why);
        }
        add(dives);
      } else {
        firstError.current = firstError.current ?? z.error ?? null;
        diag('DIVECLOUD', `${z.name}: ${z.error}`);
      }
      if (z.name) setFileRun((r) => (r ? { ...r, done: r.done + 1, failed: r.failed + (z.files ? 0 : 1) } : r));
      return;
    }
    if (msg.type === 'page') {
      diag('DIVECLOUD', `Page ${msg.url}`);
      const d = msg.html ? diveFromPage(msg.html, msg.url ?? '') : null;
      if (d) add([d]);
      enqueue(candidateLinks(msg.links ?? []));
    } else if (msg.type === 'json' && msg.body) {
      // The activity map embeds its points as a script array ("var scriptOutlets = [...]").
      const embedded = /scriptOutlets\s*=\s*(\[[\s\S]*?\]);/.exec(msg.body)?.[1];
      const jsonText = embedded ? embedded.replace(/,\s*([}\]])/g, '$1') : msg.body;
      const dives = divesFromJson(jsonText, msg.url ?? 'json');
      if (msg.url?.includes('refreshLocation') && !shapes.current.has('refreshLocation')) {
        shapes.current.add('refreshLocation');
        diag('DIVECLOUD', `refreshLocation sample: ${msg.body.replace(/\s+/g, ' ').slice(0, 3000)}`);
      }
      if (dives.length) {
        diag('DIVECLOUD', `JSON ${msg.url}: ${dives.length} dives`);
        add(dives);
      } else if (msg.url && !shapes.current.has(msg.url)) {
        shapes.current.add(msg.url);
        diag('DIVECLOUD', `JSON ${msg.url} fields: ${jsonShape(msg.body)}`);
      }
    } else if (msg.type === 'fetched') {
      const html = msg.html ?? '';
      if (msg.error || (msg.status ?? 200) >= 400) diag('DIVECLOUD', `Fetch ${msg.url}: ${msg.error ?? msg.status}`);
      const trimmed = html.trimStart();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) add(divesFromJson(html, msg.url ?? ''));
      else {
        const d = diveFromPage(html, msg.url ?? '');
        if (d) add([d]);
        else enqueue(linksInHtml(html, msg.url ?? DIVECLOUD_START));
      }
      inflight.current = Math.max(0, inflight.current - 1);
      fetchNext();
    }
  };

  // The one button: every dive file on the list (or, without a file list, the dive pages), then saving.
  const startCrawl = () => {
    auto.current = true;
    firstError.current = null;
    startFiles(mine);
  };

  const plan = useMemo(
    () => planDiveCloud([...found.values()], clock.data ?? [], devices.data ?? []),
    [found, clock.data, devices.data],
  );
  const matched = plan.matches;
  const ownNew = plan.allOwn ? [...plan.other.values()].reduce((n, l) => n + l.length, 0) : plan.ownSerial !== null ? (plan.other.get(plan.ownSerial)?.length ?? 0) : 0;
  const addOther = [...plan.other.values()].reduce((n, l) => n + l.length, 0) - ownNew;
  const addNew = plan.addOwn.length + ownNew;
  const toSave = matched.length + addNew + addOther;
  const crawling = (!!crawl && crawl.done < crawl.total) || (!!fileRun && fileRun.done < fileRun.total);

  const [progress, setProgress] = useState<{ done: number; total: number; phase: string } | null>(null);
  const [result, setResult] = useState<{ lines: string[]; groups: { offsetMin: number; ids: number[] }[] } | null>(null);
  const [fixing, setFixing] = useState(false);

  const save = async () => {
    setSaving(true);
    // The browser closes: the import runs with its own screen and a counter.
    setProgress({ done: 0, total: toSave, phase: 'Przygotowuję' });
    try {
      const byDive = new Map<ZxuDive, string>();
      for (const d of found.values()) {
        const t = texts.current.get(key(d));
        if (t) byDive.set(d as ZxuDive, t);
      }
      const r = await applyDiveCloudPlan(plan, byDive, (done, total, phase) => setProgress({ done, total, phase }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const groups = await tripOffsets(plan.matches);
      setResult({
        lines: [
          tr('Uzupełnione nurkowania: {times} (GPS: {gps}, miejsca: {sites})', { times: r.times, gps: r.gps, sites: r.sites }),
          r.addedOwn ? tr('Dodane brakujące z Twojego zegarka: {addedOwn}', { addedOwn: r.addedOwn }) : '',
          r.addedOther ? tr('Dodane z innych zegarków: {addedOther} (w Logbooku przełącznik „Inne zegarki”)', { addedOther: r.addedOther }) : '',
          r.sitesFound ? tr('GPS znaleziony po nazwie miejsca: {sitesFound}', { sitesFound: r.sitesFound }) : '',
        ].filter(Boolean),
        groups,
      });
    } catch (e) {
      diag('DIVECLOUD', `Save failed: ${(e as Error).message}`);
      setResult({ lines: [tr('Błąd: {message}', { message: (e as Error).message }), tr('Logbook ma kopię sprzed importu (Więcej → Kopie zapasowe).')], groups: [] });
    } finally {
      setProgress(null);
      setSaving(false);
    }
  };

  // Everything downloaded: save straight away.
  useEffect(() => {
    if (!finished || !auto.current || crawling || needForm || saving) return;
    auto.current = false;
    const files = [...found.values()].filter(isFile).length;
    diag('DIVECLOUD', `Auto save: found ${found.size} (files ${files}), matched ${matched.length}, new ${addNew}, other ${addOther}, own serial ${plan.ownSerial ?? '-'}, logbook ${clock.data?.length ?? '?'}`);
    if (toSave) setTimeout(save, 0);
    else {
      const why = firstError.current ? `\n\n${firstError.current.slice(0, 300)}` : '';
      setTimeout(() => Alert.alert(tr('Nic do zapisania'), tr('Pobrane: {size}, w tym plików z profilem: {files}. Wyślij mi Diagnostykę (Więcej → O aplikacji).', { size: found.size, files }) + why), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, plan]);

  // Logged in: keep the login on the phone (only now, so a typo is never saved).
  useEffect(() => {
    if (!loggedIn || !typed.current) return;
    const c = typed.current;
    typed.current = null;
    SecureStore.setItemAsync(LOGIN_KEY, JSON.stringify(c))
      .then(() => setSaved(c))
      .catch((e: Error) => diag('DIVECLOUD', `Login not kept: ${e.message}`));
  }, [loggedIn]);

  // Logged in and the list is there: start on its own, nothing to tap.
  useEffect(() => {
    if (!loggedIn || !mine.length || autoStarted.current || crawling || saving) return;
    autoStarted.current = true;
    diag('DIVECLOUD', `Auto start: ${mine.length} files on the list`);
    setTimeout(startCrawl, 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn, mine.length]);

  // Logged in but somewhere else than the file list: open it.
  useEffect(() => {
    if (!loggedIn || mine.length) return;
    const t = setTimeout(() => {
      if (!mine.length && !/\/files/i.test(url.current)) web.current?.injectJavaScript(`location.href = 'https://divecloud.net/files'; true;`);
    }, 6000);
    return () => clearTimeout(t);
  }, [loggedIn, mine.length]);

  if (progress || result) {
    const allSaved = !!progress && progress.total > 0 && progress.done >= progress.total;
    const pct = progress && progress.total ? progress.done / progress.total : 1;
    const rest = result ? result.groups.reduce((n, g) => n + g.ids.length, 0) : 0;
    return (
      <View style={[styles.screen, styles.center]}>
        {progress ? (
          <>
            <Text style={styles.bigNumber}>{`${Math.min(progress.done, progress.total)}/${progress.total}`}</Text>
            <Text style={styles.bigLabel}>{tr('Zapisane nurkowania')}</Text>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%` }]} />
            </View>
            {allSaved ? <Text style={styles.doneLine}>{tr('Wszystkie nurkowania zapisane. Jeszcze chwila:')}</Text> : null}
            <View style={styles.row}>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.phase}>{progress.phase}</Text>
            </View>
            <Text style={styles.hint}>{tr('Nie zamykaj aplikacji. Przed zapisem zrobiłem kopię logbooka.')}</Text>
          </>
        ) : result ? (
          <>
            <Ionicons name="checkmark-circle" size={64} color={colors.accent} />
            <Text style={styles.doneTitle}>{tr('Zapisano')}</Text>
            {result.lines.map((l) => (
              <Text key={l} style={styles.doneLine}>
                {l}
              </Text>
            ))}
            <Text style={styles.hint}>{tr('Twoje ręczne GPS, miejsca i notatki zostały bez zmian. Podobne nurkowania znajdziesz w „Potencjalne duplikaty”.')}</Text>
            {rest ? (
              <View style={styles.offsetBox}>
                <Text style={styles.doneLine}>{tr('Zegarek różni się od telefonu ({join}). Poprawić tak samo {rest}  nurkowań z tych wyjazdów, których nie ma w DiveCloud?', { join: result.groups.map((g) => formatOffset(g.offsetMin)).join(', '), rest })}</Text>
                <View style={styles.buttons}>
                  <View style={{ flex: 1 }}>
                    <Button title={tr('Nie')} variant="secondary" onPress={() => setResult({ ...result, groups: [] })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      title={tr('Popraw ({rest})', { rest })}
                      loading={fixing}
                      onPress={async () => {
                        setFixing(true);
                        await applyTripOffsets(result.groups);
                        setFixing(false);
                        setResult({ ...result, groups: [], lines: [...result.lines, tr('Poprawione godziny: {rest}', { rest })] });
                      }}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <View style={[styles.buttons, { alignSelf: 'stretch' }]}>
                <View style={{ flex: 1 }}>
                  <Button title={tr('Logbook')} icon="book-outline" variant="secondary" onPress={() => router.replace('/logbook')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title={tr('Gotowe')} icon="checkmark" onPress={() => router.back()} />
                </View>
              </View>
            )}
          </>
        ) : null}
      </View>
    );
  }

  const working = fileRun && fileRun.done < fileRun.total;
  const statusTitle = needForm
    ? tr('Pobierz jedno nurkowanie ręcznie')
    : working
      ? tr('Pobieram nurkowania {done} z {total}', { done: fileRun.done, total: fileRun.total })
      : crawl && crawl.done < crawl.total
        ? tr('Przeglądam strony {done}/{total}…', { done: crawl.done, total: crawl.total })
        : mine.length
          ? tr('Nurkowań na liście: {length}', { length: mine.length })
          : tr('Szukam listy nurkowań…');
  const overlay = loggedIn && !showSite && !needForm;

  return (
    <View style={styles.screen}>
      <View style={{ flex: 1 }}>
        <WebView
          ref={web}
          source={{ uri: DIVECLOUD_START }}
          style={styles.web}
          injectedJavaScriptBeforeContentLoaded={HOOK_JS}
          injectedJavaScript={SCAN_JS}
          onMessage={onMessage}
          onLoadStart={() => setLoading(true)}
          onNavigationStateChange={(e) => {
            url.current = e.url;
            if (/divecloud\.net/i.test(e.url)) setLoggedIn(!isLoginUrl(e.url));
          }}
          onShouldStartLoadWithRequest={(e) => {
            if (!isDownloadUrl(e.url)) return true;
            // A file download: the WebView cannot hand it to us, so fetch it in the page instead.
            diag('DIVECLOUD', `Download navigation: ${e.url}`);
            web.current?.injectJavaScript(`window.__ssFetchFile && window.__ssFetchFile(${JSON.stringify(e.url)}); true;`);
            return false;
          }}
          onLoadEnd={() => {
            setLoading(false);
            // The login kept from last time: filled in once (if it fails, the user types it again).
            if (saved && !autoLogin.current && isLoginUrl(url.current || DIVECLOUD_START)) {
              autoLogin.current = true;
              diag('DIVECLOUD', 'Logging in with the kept login');
              web.current?.injectJavaScript(`window.__ssLogin && window.__ssLogin(${JSON.stringify(saved.email)}, ${JSON.stringify(saved.password)}); true;`);
            }
          }}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
        />
        {overlay ? (
          <View style={[StyleSheet.absoluteFill, styles.overlay]}>
            <Ionicons name="cloud-done-outline" size={56} color={colors.accent} />
            <Text style={styles.doneTitle}>{tr('Zalogowano do DiveCloud')}</Text>
            <Text style={styles.doneLine}>{statusTitle}</Text>
            {working ? (
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.round((fileRun.done / Math.max(1, fileRun.total)) * 100)}%` }]} />
              </View>
            ) : null}
            {mine.length && !working ? <Text style={styles.hint}>{serialCounts.map(([s, n]) => tr('zegarek {s}: {n}', { s, n })).join(', ')}</Text> : null}
            {fileRun?.failed ? <Text style={styles.hint}>{tr('Nieudane: {failed}', { failed: fileRun.failed })}</Text> : null}
            {loading || crawling || saving || !mine.length ? <ActivityIndicator color={colors.accent} /> : null}
            <Pressable onPress={() => setShowSite(true)} hitSlop={10}>
              <Text style={styles.link}>{tr('Pokaż stronę DiveCloud')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={styles.panel}>
        {overlay ? null : (
          <View style={styles.row}>
            <Pressable onPress={() => web.current?.goBack()} hitSlop={10}>
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{loggedIn ? statusTitle : tr('Zaloguj się do DiveCloud')}</Text>
              <Text style={styles.hint}>
                {needForm
                  ? tr('Przy dowolnym nurkowaniu stuknij Options → Download. Potem reszta pobierze się sama.')
                  : loggedIn
                    ? tr('Import rusza sam, gdy lista nurkowań się wczyta.')
                    : saved
                      ? tr('Loguję zapamiętanym kontem {email}…', { email: saved.email })
                      : tr('Konto DiverLog+. Dane logowania zapamiętam tylko na tym telefonie, następnym razem zaloguję sam.')}
              </Text>
            </View>
            {loading || crawling ? <ActivityIndicator color={colors.accent} /> : null}
          </View>
        )}
        <Button
          title={crawling ? tr('Pobieram…') : tr('Importuj wszystkie nurkowania')}
          icon="cloud-download-outline"
          onPress={startCrawl}
          disabled={crawling || saving}
          loading={crawling || saving}
        />
        {!loggedIn ? (
          <Pressable onPress={() => setHelp((h) => !h)} hitSlop={10}>
            <Text style={[styles.link, { textAlign: 'center' }]}>{help ? tr('Ukryj pomoc') : tr('Jak to zrobić? Krok po kroku')}</Text>
          </Pressable>
        ) : null}
        {help && !loggedIn ? (
          <ScrollView style={{ maxHeight: 260 }}>
            <DiveCloudSteps />
          </ScrollView>
        ) : null}
        {saved && !loggedIn ? (
          <Pressable
            onPress={() => {
              SecureStore.deleteItemAsync(LOGIN_KEY).catch(() => {});
              setSaved(null);
            }}
            hitSlop={10}
          >
            <Text style={[styles.link, { textAlign: 'center' }]}>{tr('Zapomnij zapamiętane logowanie')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  web: { flex: 1, backgroundColor: '#fff' },
  panel: { padding: space.m, paddingBottom: space.l, gap: space.s, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  buttons: { flexDirection: 'row', gap: space.s },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.m },
  bigNumber: { color: colors.accent, fontSize: 64, fontWeight: '800', lineHeight: 72, fontVariant: ['tabular-nums'] },
  bigLabel: { color: colors.text, fontSize: 16 },
  bar: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden', marginTop: space.m },
  barFill: { height: 8, backgroundColor: colors.accent },
  phase: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  overlay: { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.m },
  link: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  doneTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  doneLine: { color: colors.text, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  offsetBox: { alignSelf: 'stretch', gap: space.m, backgroundColor: colors.surface, borderRadius: 12, padding: space.l, borderWidth: 1, borderColor: colors.border },
});
