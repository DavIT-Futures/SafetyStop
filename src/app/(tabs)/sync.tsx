import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FoundComputer, requestBluetoothPermissions, scanForDiveComputers, waitForBluetooth } from '@/ble/bleManager';
import { DownloadHandle, downloadDives, SyncReport } from '@/ble/download';
import { HelpIcon } from '@/components/HelpIcon';
import { PinPrompt } from '@/components/PinPrompt';
import { Badge, Button, Card, SectionTitle } from '@/components/ui';
import { COMPUTER_COUNT, STATUS, supportStatus } from '@/data/computers';
import { deviceLabel, getMeta, listDevices, listDives } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { describe } from '@/diagnosticsMessages';
import { formatDate, formatMinutes, formatTime, formatTimestamp } from '@/dive/summary';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

type Phase = 'idle' | 'scanning' | 'downloading';
type LiveWarning = { title: string; severity: 'info' | 'warning' | 'error'; count: number };

const SCAN_TIMEOUT_MS = 30000;

export default function SyncScreen() {
  const devices = useQuery(listDevices);
  const lastReport = useQuery(async () => {
    const json = await getMeta('lastSyncReport');
    return json ? (JSON.parse(json) as SyncReport) : null;
  });

  const verbose = useQuery(async () => (await getMeta('verboseLog')) === '1');
  const [phase, setPhase] = useState<Phase>('idle');
  const [found, setFound] = useState<FoundComputer[]>([]);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [counts, setCounts] = useState({ received: 0, added: 0 });
  const [warnings, setWarnings] = useState<LiveWarning[]>([]);
  const [pinVisible, setPinVisible] = useState(false);
  const [fullResync, setFullResync] = useState(false);

  const stopScan = useRef<(() => void) | null>(null);
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const download = useRef<DownloadHandle | null>(null);
  const pinResolver = useRef<((pin: string | null) => void) | null>(null);
  const autoTarget = useRef<string | null>(null);

  const endScan = useCallback(() => {
    stopScan.current?.();
    stopScan.current = null;
    if (scanTimer.current) clearTimeout(scanTimer.current);
    scanTimer.current = null;
  }, []);

  useEffect(
    () => () => {
      endScan();
      download.current?.cancel();
      deactivateKeepAwake('sync').catch(() => {});
    },
    [endScan],
  );

  const start = useCallback(
    (computer: FoundComputer) => {
      endScan();
      diag('UI', `Selected ${computer.model} ${computer.bleName}${fullResync ? ' (full resync)' : ''}`);
      setPhase('downloading');
      // Screen-off during a download can drop the Bluetooth link.
      activateKeepAwakeAsync('sync').catch(() => {});
      setProgress(0);
      setCounts({ received: 0, added: 0 });
      setWarnings([]);

      const handle = downloadDives(
        computer.device.id,
        computer.bleName,
        computer.model,
        {
          onStatus: setStatus,
          onProgress: setProgress,
          onDive: (received, added) => setCounts({ received, added }),
          onWarning: (level, message) => {
            const d = describe(message, level);
            if (d.severity === 'info') return;
            setWarnings((list) => {
              const existing = list.find((w) => w.title === d.title);
              return existing
                ? list.map((w) => (w === existing ? { ...w, count: w.count + 1 } : w))
                : [...list, { title: d.title, severity: d.severity, count: 1 }];
            });
          },
          requestPin: () =>
            new Promise((resolve) => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              pinResolver.current = resolve;
              setPinVisible(true);
            }),
        },
        { fullResync, verbose: verbose.data ?? false },
      );
      download.current = handle;
      handle.promise.then((report) => {
        download.current = null;
        deactivateKeepAwake('sync').catch(() => {});
        Haptics.notificationAsync(report.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
        setStatus(report.message);
        setPhase('idle');
        setFullResync(false);
      });
    },
    [endScan, fullResync, verbose.data],
  );

  const scan = async (target?: string) => {
    setFound([]);
    setStatus('');
    autoTarget.current = target ?? null;
    if (!(await requestBluetoothPermissions())) {
      setStatus(tr('Brak uprawnień do Bluetooth. Włącz je w ustawieniach telefonu.'));
      return;
    }
    try {
      await waitForBluetooth();
    } catch (e) {
      setStatus((e as Error).message);
      return;
    }
    setPhase('scanning');
    setStatus(target ? tr('Szukam {target}… Włącz Bluetooth w komputerze nurkowym.', { target }) : tr('Szukam komputera… Włącz Bluetooth w komputerze nurkowym.'));
    stopScan.current = scanForDiveComputers(
      (c) => {
        if (autoTarget.current && c.bleName === autoTarget.current) {
          start(c);
          return;
        }
        setFound((list) => (list.some((x) => x.device.id === c.device.id) ? list : [...list, c]));
      },
      (e) => {
        endScan();
        setStatus(tr('Błąd skanowania: {message}', { message: e.message }));
        setPhase('idle');
      },
    );
    scanTimer.current = setTimeout(() => {
      endScan();
      setPhase('idle');
      setStatus(tr('Nie znaleziono komputera. Sprawdź, czy ma włączony Bluetooth, i spróbuj ponownie.'));
    }, SCAN_TIMEOUT_MS);
  };

  const onPin = (pin: string | null) => {
    setPinVisible(false);
    pinResolver.current?.(pin);
    pinResolver.current = null;
  };

  const known = (devices.data ?? []).filter((d) => !d.imported);
  const report = lastReport.data;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {phase === 'idle' ? (
        <>
          {known.map((d) => (
            <Card key={d.id}>
              <View style={styles.deviceHead}>
                <Ionicons name="watch-outline" size={26} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deviceName}>{deviceLabel(d)}</Text>
                  <Text style={styles.meta}>
                    {d.name ? `${d.model} · ${d.bleName}` : d.bleName}
                    {d.lastSync ? tr(' · ostatnio {timestamp}', { timestamp: formatTimestamp(d.lastSync) }) : ''}
                  </Text>
                </View>
              </View>
              <Button title={fullResync ? tr('Zgraj wszystko od nowa') : tr('Zgraj nowe nurkowania')} icon="sync" onPress={() => scan(d.bleName)} />
            </Card>
          ))}
          <Button
            title={known.length ? tr('Inny komputer') : tr('Szukaj komputera nurkowego')}
            icon="bluetooth"
            variant={known.length ? 'secondary' : 'primary'}
            onPress={() => scan()}
          />
          <Pressable onPress={() => router.push('/computers')} style={styles.toggle}>
            <Ionicons name="list-outline" size={20} color={colors.muted} />
            <Text style={styles.toggleText}>{tr('Obsługiwane komputery ({COMPUTER_COUNT}): Aqualung, Shearwater, Suunto, Mares, Scubapro…', { COMPUTER_COUNT })}</Text>
          </Pressable>
          {known.length ? (
            <Pressable onPress={() => setFullResync((v) => !v)} style={styles.toggle}>
              <Ionicons name={fullResync ? 'checkbox' : 'square-outline'} size={20} color={colors.muted} />
              <Text style={styles.toggleText}>{tr('Zgraj wszystkie nurkowania od nowa (nie tylko nowe)')}</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <Button title={tr('Anuluj')} icon="close" variant="secondary" onPress={() => {
          endScan();
          if (download.current) download.current.cancel();
          else setPhase('idle');
        }} />
      )}

      {status ? <Text style={styles.status}>{status}</Text> : null}

      {phase === 'scanning' ? (
        <>
          <ActivityIndicator color={colors.accent} style={{ marginTop: space.l }} />
          {found.map((c) => (
            <Card key={c.device.id} onPress={() => start(c)}>
              <View style={styles.foundHead}>
                <Text style={[styles.deviceName, { flex: 1 }]}>{c.model}</Text>
                {supportStatus(c.model) !== 'tested' ? (
                  <Badge text={STATUS[supportStatus(c.model)].label} tone={STATUS[supportStatus(c.model)].tone} />
                ) : null}
              </View>
              <Text style={styles.meta}>
                {c.bleName}
                {c.rssi !== null ? tr(' · sygnał {rssi} dBm', { rssi: c.rssi }) : ''}
              </Text>
            </Card>
          ))}
        </>
      ) : null}

      {phase === 'downloading' ? (
        <Card>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
          <View style={styles.countsRow}>
            <Text style={styles.count}>{Math.round(progress * 100)}%</Text>
            <Text style={styles.count}>{tr('zgrane: {received} · nowe: {added}', { received: counts.received, added: counts.added })}</Text>
          </View>
          <Text style={styles.hint}>{tr('Trzymaj zegarek blisko telefonu i nie wyłączaj ekranu.')}</Text>
        </Card>
      ) : null}

      {warnings.length ? (
        <Card>
          {warnings.map((w) => (
            <View key={w.title} style={styles.warningRow}>
              <Ionicons name={w.severity === 'error' ? 'close-circle' : 'warning'} size={18} color={w.severity === 'error' ? colors.error : colors.warning} />
              <Text style={styles.warningText}>{w.title}</Text>
              {w.count > 1 ? <Text style={styles.meta}>×{w.count}</Text> : null}
            </View>
          ))}
        </Card>
      ) : null}

      {phase === 'idle' && report ? (
        <>
          <SectionTitle right={<HelpIcon topic="faq" />}>{tr('Ostatnie zgrywanie')}</SectionTitle>
          <Card
            onPress={() => {
              const only = report.newIds?.length === 1 ? report.newIds[0] : null;
              if (only !== null) router.push(`/dive/${only}`);
              else if (report.added) router.push('/logbook');
              else router.push('/diagnostics');
            }}
          >
            <View style={styles.reportHead}>
              <Ionicons name={report.ok ? 'checkmark-circle' : 'alert-circle'} size={22} color={report.ok ? colors.accent : colors.error} />
              <Text style={styles.deviceName}>{report.message}</Text>
            </View>
            <Text style={styles.meta}>
              {formatTimestamp(report.at)} · {report.model} · {report.durationSec} s
            </Text>
            <View style={styles.badges}>
              <Badge text={tr('nowe: {n}', { n: report.added })} tone="accent" />
              {report.warnings ? <Badge text={tr('ostrzeżenia {warnings}', { warnings: report.warnings })} tone="warning" /> : null}
              {report.errors ? <Badge text={tr('błędy {errors}', { errors: report.errors })} tone="error" /> : null}
            </View>
            <Pressable onPress={() => router.push('/diagnostics')} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
              <Text style={styles.link}>{tr('Diagnostyka →')}</Text>
            </Pressable>
          </Card>
          {report.added ? <NewDives ids={report.newIds ?? null} count={report.added} /> : null}
        </>
      ) : null}

      <PinPrompt visible={pinVisible} onSubmit={onPin} />
    </ScrollView>
  );
}

/** Dives from the last download: tap one to set its site and GPS first. */
function NewDives({ ids, count }: { ids: number[] | null; count: number }) {
  const key = ids ? ids.join(',') : `last${count}`;
  // Reports from before 1.6.0 have no ids: take the newest dives instead.
  const dives = useQuery(async () => (ids ? listDives({ ids }) : (await listDives()).slice(0, count)), [key]);
  if (!dives.data?.length) return null;
  const missing = dives.data.filter((d) => !d.hasGps).length;
  return (
    <>
      <SectionTitle right={<HelpIcon topic="gps" />}>{tr('Nowe nurkowania ({n})', { n: dives.data.length })}</SectionTitle>
      {missing ? <Text style={styles.hint}>{tr('Stuknij nurkowanie, żeby wybrać miejsce i GPS: to najważniejsze, póki pamiętasz, gdzie było.')}</Text> : null}
      {dives.data.map((d) => (
        <Pressable
          key={d.id}
          onPress={() => router.push(`/dive/${d.id}`)}
          style={({ pressed }) => [styles.newRow, !d.hasGps && styles.newRowTodo, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name={d.hasGps ? 'location' : 'location-outline'} size={22} color={d.hasGps ? colors.accent : colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.newSite} numberOfLines={1}>
              {d.siteName ?? tr('Gdzie to było?')}
            </Text>
            <Text style={styles.meta}>
              {formatDate(d.datetime)} {formatTime(d.datetime)} · {d.maxDepth?.toFixed(1) ?? '–'} m · {formatMinutes(d.durationSec)} min
            </Text>
          </View>
          {!d.hasGps ? <Text style={styles.newAction}>{tr('Wybierz')}</Text> : null}
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  foundHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.m, paddingBottom: 48 },
  deviceHead: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginBottom: space.m },
  deviceName: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  status: { color: colors.muted, fontSize: 15 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.s },
  toggleText: { color: colors.muted, fontSize: 14, flex: 1 },
  progressTrack: { height: 8, backgroundColor: colors.surfaceAlt, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 8, backgroundColor: colors.accent },
  countsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.s },
  count: { color: colors.text, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13, marginTop: space.s },
  warningRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: 4 },
  warningText: { color: colors.text, fontSize: 14, flex: 1 },
  reportHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  badges: { flexDirection: 'row', gap: space.s, marginTop: space.s, flexWrap: 'wrap' },
  link: { color: colors.accent, fontSize: 14, marginTop: space.s },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  newRowTodo: { borderColor: colors.warning },
  newSite: { color: colors.text, fontSize: 16, fontWeight: '600' },
  newAction: { color: colors.warning, fontSize: 13, fontWeight: '700' },
});
