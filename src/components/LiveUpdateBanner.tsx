import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import * as Haptics from 'expo-haptics';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { diag } from '@/diagnostics';
import { colors, space } from '@/theme';
import { APK_URL, APP_VERSION } from '@/version';

import { tr } from '@/i18n';

const REPO = 'DavIT-Futures/SafetyStop';
const CHANGELOG_URL = `https://raw.githubusercontent.com/${REPO}/main/src/data/changelog.json`;
const RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
/** While the app is open: look for a new version this often, and when it comes back to the foreground. */
const CHECK_EVERY_MS = 10 * 60 * 1000;
const MIN_GAP_MS = 2 * 60 * 1000;

type Remote = { version: string | null; title: string | null; apkBuild: number | null; apkName: string | null };

const newer = (a: string, b: string) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
};

async function fetchRemote(): Promise<Remote> {
  const out: Remote = { version: null, title: null, apkBuild: null, apkName: null };
  try {
    const res = await fetch(CHANGELOG_URL, { headers: { 'Cache-Control': 'no-cache' } });
    if (res.ok) {
      const c = (await res.json()) as { current: string; releases: { version: string; title: string }[] };
      out.version = c.current;
      out.title = c.releases.find((r) => r.version === c.current)?.title ?? null;
    }
  } catch {
    // Offline: the banner just shows no version number.
  }
  try {
    const res = await fetch(RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.ok) {
      const r = (await res.json()) as { tag_name?: string; name?: string };
      const m = /build(\d+)$/.exec(r.tag_name ?? '');
      if (m) {
        out.apkBuild = Number(m[1]);
        out.apkName = r.name ?? null;
      }
    }
  } catch {
    // ignore
  }
  return out;
}

/**
 * Watches for new versions while the app is open (every 10 minutes and on
 * return to the foreground) and shows a banner at the top of every screen:
 * an over-the-air update is downloaded in the background and applied with a
 * restart; a new APK (native changes) links to the download.
 */
export function LiveUpdateBanner() {
  const insets = useSafeAreaInsets();
  const { isUpdatePending, isDownloading, downloadedUpdate, availableUpdate, downloadError, checkError } = Updates.useUpdates();
  const [remote, setRemote] = useState<Remote | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const lastCheck = useRef(0);
  const [slide] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (downloadError) diag('UPDATE', `Download failed: ${downloadError.message}`);
    if (checkError) diag('UPDATE', `Check failed: ${checkError.message}`);
  }, [downloadError, checkError]);

  useEffect(() => {
    const check = async () => {
      if (Date.now() - lastCheck.current < MIN_GAP_MS) return;
      lastCheck.current = Date.now();
      setRemote(await fetchRemote());
      if (!Updates.isEnabled) return;
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          diag('UPDATE', 'New update found while running, downloading');
          await Updates.fetchUpdateAsync();
        }
      } catch (e) {
        diag('UPDATE', `Background check failed: ${(e as Error).message}`);
      }
    };
    const first = setTimeout(check, 8000); // after the start-up check
    const timer = setInterval(check, CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  const installedBuild = Number(Application.nativeBuildVersion ?? 0);
  const remoteVersion = remote?.version && newer(remote.version, APP_VERSION) ? remote.version : null;

  let banner: { key: string; icon: 'sparkles' | 'download-outline'; title: string; text: string | null; action?: { label: string; run: () => void }; busy?: boolean } | null = null;
  if (remote?.apkBuild && installedBuild && remote.apkBuild > installedBuild) {
    banner = {
      key: `apk-${remote.apkBuild}`,
      icon: 'download-outline',
      title: tr('Nowy APK: {v}', { v: remote.apkName ?? `build ${remote.apkBuild}` }),
      text: tr('Ta wersja wymaga instalacji nowego pliku.'),
      action: { label: tr('Pobierz'), run: () => Linking.openURL(APK_URL) },
    };
  } else if (isUpdatePending) {
    banner = {
      key: `ota-${downloadedUpdate?.updateId ?? 'pending'}`,
      icon: 'sparkles',
      title: remoteVersion ? tr('Nowa wersja {remoteVersion} gotowa', { remoteVersion }) : tr('Nowa wersja gotowa'),
      text: remoteVersion ? remote?.title ?? null : null,
      action: { label: tr('Uruchom ponownie'), run: () => Updates.reloadAsync().catch(() => {}) },
    };
  } else if (isDownloading) {
    banner = {
      key: `dl-${availableUpdate?.updateId ?? ''}`,
      icon: 'sparkles',
      title: remoteVersion ? tr('Pobieram wersję {remoteVersion}…', { remoteVersion }) : tr('Pobieram nową wersję…'),
      text: null,
      busy: true,
    };
  }
  const visible = banner !== null && banner.key !== dismissed;
  const key = banner?.key;

  useEffect(() => {
    Animated.spring(slide, { toValue: visible ? 1 : 0, useNativeDriver: true, bounciness: 4 }).start();
    if (visible && key && !key.startsWith('dl-')) {
      diag('UPDATE', `Banner: ${key}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [visible, key, slide]);

  if (!banner || !visible) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 6 }]}>
      <Animated.View
        style={[
          styles.banner,
          { opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }] },
        ]}
      >
        {banner.busy ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : (
          <Ionicons name={banner.icon} size={20} color={colors.accent} />
        )}
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {banner.title}
          </Text>
          {banner.text ? (
            <Text style={styles.text} numberOfLines={2}>
              {banner.text}
            </Text>
          ) : null}
        </View>
        {banner.action ? (
          <Pressable onPress={banner.action.run} style={styles.action} hitSlop={6}>
            <Text style={styles.actionText}>{banner.action.label}</Text>
          </Pressable>
        ) : null}
        {!banner.busy ? (
          <Pressable onPress={() => setDismissed(banner.key)} hitSlop={10}>
            <Ionicons name="close" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.m, right: space.m, zIndex: 1000, elevation: 1000 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: space.m,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  body: { flex: 1 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 12, marginTop: 1 },
  action: { backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  actionText: { color: colors.onAccent, fontSize: 13, fontWeight: '700' },
});
