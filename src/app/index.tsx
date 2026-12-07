import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import type { RawDive } from '@modules/dive-computer';
import { LogLevel } from '@modules/dive-computer';

import { FoundComputer, requestBluetoothPermissions, scanForDiveComputers, waitForBluetooth } from '@/ble/bleManager';
import { DownloadHandle, downloadDives } from '@/ble/download';
import { PinPrompt } from '@/components/PinPrompt';
import { UpdateBanner, versionLabel } from '@/components/UpdateBanner';
import { diag, getPreviousRun, readCurrentLog } from '@/diagnostics';
import { ascentWarnings, formatDateTime, formatDuration, minTemperature } from '@/dive/summary';
import { colors } from '@/theme';

type Phase = 'idle' | 'scanning' | 'downloading' | 'done';

/**
 * First test screen: find the dive computer over Bluetooth and download its
 * dives. Proves the BLE ↔ libdivecomputer path end to end.
 */
export default function DownloadScreen() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [found, setFound] = useState<FoundComputer[]>([]);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [dives, setDives] = useState<RawDive[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [pinVisible, setPinVisible] = useState(false);
  const [previousRun] = useState(getPreviousRun);
  const [fileLog, setFileLog] = useState('');

  const stopScan = useRef<(() => void) | null>(null);
  const download = useRef<DownloadHandle | null>(null);
  const pinResolver = useRef<((pin: string | null) => void) | null>(null);

  const addLog = useCallback((line: string) => setLog((l) => [...l.slice(-300), line]), []);

  const toggleLog = () => {
    if (!showLog) setFileLog(readCurrentLog());
    setShowLog((v) => !v);
  };

  const shareLog = (text: string) => {
    Share.share({ message: text.slice(-60000) }).catch(() => {});
  };

  useEffect(() => () => {
    stopScan.current?.();
    download.current?.cancel();
  }, []);

  const startScan = async () => {
    setFound([]);
    setStatus('');
    if (!(await requestBluetoothPermissions())) {
      setStatus('Brak uprawnień do Bluetooth');
      return;
    }
    try {
      await waitForBluetooth();
    } catch (e) {
      setStatus((e as Error).message);
      return;
    }
    setPhase('scanning');
    setStatus('Szukam komputera… Włącz Bluetooth w komputerze nurkowym.');
    stopScan.current = scanForDiveComputers(
      (c) =>
        setFound((list) =>
          list.some((x) => x.device.id === c.device.id)
            ? list.map((x) => (x.device.id === c.device.id ? c : x))
            : [...list, c],
        ),
      (e) => {
        setStatus(`Błąd skanowania: ${e.message}`);
        setPhase('idle');
      },
    );
  };

  const start = (computer: FoundComputer) => {
    diag('UI', `Selected ${computer.model} ${computer.bleName}`);
    stopScan.current?.();
    stopScan.current = null;
    setPhase('downloading');
    setDives([]);
    setProgress(0);
    setLog([]);

    const handle = downloadDives(computer.device.id, computer.bleName, {
      onStatus: setStatus,
      onProgress: setProgress,
      onDevInfo: (i) => addLog(`Model ${i.model.toString(16)}, firmware ${i.firmware}, nr seryjny ${i.serial}`),
      onDive: (d) => setDives((list) => [...list, d]),
      onLog: (level, message) => addLog(`${LogLevel[level] ?? level}: ${message}`),
      requestPin: () =>
        new Promise((resolve) => {
          pinResolver.current = resolve;
          setPinVisible(true);
        }),
    });
    download.current = handle;

    handle.promise.then((result) => {
      download.current = null;
      setStatus(result.message);
      setPhase('done');
    });
  };

  const onPin = (pin: string | null) => {
    setPinVisible(false);
    pinResolver.current?.(pin);
    pinResolver.current = null;
  };

  return (
    <View style={styles.screen}>
      <UpdateBanner />

      {previousRun.crashed && previousRun.log ? (
        <View style={styles.crash}>
          <Text style={styles.crashTitle}>Poprzednie uruchomienie zakończyło się błędem</Text>
          {previousRun.lastExit ? <Text style={styles.crashText}>{previousRun.lastExit}</Text> : null}
          <Pressable onPress={() => shareLog(`${previousRun.lastExit ?? ''}\n\n${previousRun.log}`)}>
            <Text style={styles.crashAction}>Udostępnij log błędu</Text>
          </Pressable>
        </View>
      ) : null}

      {phase === 'idle' || phase === 'done' ? (
        <Pressable style={styles.primary} onPress={startScan}>
          <Text style={styles.primaryText}>{phase === 'done' ? 'Zgraj ponownie' : 'Szukaj komputera'}</Text>
        </Pressable>
      ) : null}

      {phase === 'downloading' ? (
        <Pressable style={styles.secondary} onPress={() => download.current?.cancel()}>
          <Text style={styles.secondaryText}>Anuluj</Text>
        </Pressable>
      ) : null}

      {status ? <Text style={styles.status}>{status}</Text> : null}

      {phase === 'downloading' ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      ) : null}

      {phase === 'scanning' ? (
        <FlatList
          data={found}
          keyExtractor={(c) => c.device.id}
          ListEmptyComponent={<ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />}
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => start(item)}>
              <Text style={styles.cardTitle}>{item.model}</Text>
              <Text style={styles.cardMeta}>
                {item.bleName}
                {item.rssi !== null ? ` · ${item.rssi} dBm` : ''}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={dives}
          keyExtractor={(d, i) => d.fingerprint || String(i)}
          renderItem={({ item }) => <DiveRow dive={item} />}
          ListFooterComponent={
            <View>
              {log.length ? <Text style={styles.warningsTitle}>Ostrzeżenia: {log.length}</Text> : null}
              <View style={styles.logRow}>
                <Pressable onPress={toggleLog}>
                  <Text style={styles.logToggle}>{showLog ? 'Ukryj log' : 'Pokaż log'}</Text>
                </Pressable>
                {showLog ? (
                  <Pressable onPress={() => shareLog(fileLog)}>
                    <Text style={styles.logToggle}>Udostępnij</Text>
                  </Pressable>
                ) : null}
              </View>
              {showLog ? (
                <ScrollView style={styles.log}>
                  <Text style={styles.logText} selectable>
                    {fileLog.slice(-20000)}
                  </Text>
                </ScrollView>
              ) : null}
              <Text style={styles.version}>{versionLabel()}</Text>
            </View>
          }
        />
      )}

      <PinPrompt visible={pinVisible} onSubmit={onPin} />
    </View>
  );
}

function DiveRow({ dive }: { dive: RawDive }) {
  const warnings = ascentWarnings(dive);
  const temp = minTemperature(dive);
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{formatDateTime(dive.datetime)}</Text>
      <Text style={styles.cardMeta}>
        {dive.maxDepth !== undefined ? `${dive.maxDepth.toFixed(1)} m` : '–'} · {formatDuration(dive.durationSec)} min
        {temp !== undefined ? ` · ${temp.toFixed(0)}°C` : ''}
        {dive.gasmixes[0] && dive.gasmixes[0].o2 > 21.5 ? ` · EAN${Math.round(dive.gasmixes[0].o2)}` : ''}
      </Text>
      {warnings > 0 ? <Text style={styles.warning}>Alarm wynurzania: {warnings}×</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: colors.background },
  primary: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: colors.onAccent, fontSize: 17, fontWeight: '700' },
  secondary: { borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  secondaryText: { color: colors.text, fontSize: 16 },
  status: { color: colors.muted, fontSize: 15 },
  progressTrack: { height: 6, backgroundColor: colors.surface, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: colors.accent },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
  cardMeta: { color: colors.muted, fontSize: 15, marginTop: 4 },
  warning: { color: colors.warning, fontSize: 14, marginTop: 6 },
  logToggle: { color: colors.accent, fontSize: 14, paddingVertical: 8 },
  version: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 16, opacity: 0.7 },
  logRow: { flexDirection: 'row', justifyContent: 'space-between' },
  warningsTitle: { color: colors.warning, fontSize: 13, marginTop: 8 },
  crash: { backgroundColor: '#3A1418', borderRadius: 12, padding: 12, gap: 4 },
  crashTitle: { color: colors.error, fontWeight: '700', fontSize: 15 },
  crashText: { color: colors.text, fontSize: 13 },
  crashAction: { color: colors.accent, fontSize: 15, fontWeight: '600', paddingTop: 4 },
  log: { maxHeight: 300, backgroundColor: colors.surface, borderRadius: 8, padding: 8 },
  logText: { color: colors.muted, fontSize: 11, fontFamily: 'monospace' },
});
