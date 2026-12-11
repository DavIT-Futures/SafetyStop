import { ComponentType, forwardRef, Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

import type { CommunitySite } from '@/cloud/community';
import { allCatalogSites, countryName } from '@/data/catalog';
import { getMeta, setMeta, type Site } from '@/db/database';
import { diag } from '@/diagnostics';
import { buildMapHtml } from '@/map/mapHtml';
import { colors } from '@/theme';

// The library's prop types intersect iOS/Android/Windows props and collapse to
// `never` with current React Native types; this is the subset we use.
type WebViewHandle = { injectJavaScript: (js: string) => void };
type MessageEvent = { nativeEvent: { data: string } };
type WebViewProps = {
  ref?: Ref<WebViewHandle>;
  originWhitelist?: string[];
  source: { html: string; baseUrl?: string };
  onMessage?: (e: MessageEvent) => void;
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  setSupportMultipleWindows?: boolean;
  style?: StyleProp<ViewStyle>;
  onError?: (e: { nativeEvent: { description: string } }) => void;
  onLoadStart?: () => void;
};
const WebView = RNWebView as unknown as ComponentType<WebViewProps>;

export type SiteMapHandle = {
  centerOn: (lat: number, lon: number, zoom?: number) => void;
};

type Props = {
  /** Show the world catalog (clustered). */
  catalog?: boolean;
  mySites?: Site[];
  divePoints?: { id?: number; lat: number; lon: number; label: string }[];
  /** Dives per site, listed in the site's popup (newest first); each opens the dive. */
  siteDives?: Map<number, { id: number; label: string }[]>;
  /** Zoom to show all my sites and dives once they are loaded (when there is no initial view). */
  fit?: boolean;
  initial?: { lat: number; lon: number; zoom: number } | null;
  /** My current position: drawn as a blue dot with an accuracy circle. */
  me?: { lat: number; lon: number; accuracy: number | null } | null;
  /** Pick mode: tap to place a marker; current value. */
  pick?: { lat: number; lon: number } | null;
  pickMode?: boolean;
  onPick?: (lat: number, lon: number) => void;
  onAdopt?: (catalogId: string) => void;
  /** Sites added by other users (their own marker colour). */
  community?: CommunitySite[];
  onAdoptCommunity?: (id: string) => void;
  onReport?: (id: string) => void;
  onOpenSite?: (id: number) => void;
  onOpenDive?: (id: number) => void;
  /** Choosing a site for a dive: popup buttons say „Wybierz to miejsce” (onOpenSite / onAdopt / onAdoptCommunity pick it). */
  chooseSite?: boolean;
};

const catalogRows = () =>
  allCatalogSites().map((s) => [s.lat, s.lon, s.name, s.country, s.type, s.maxDepth, s.id, s.diveSite ? 1 : 0]);

/** OpenStreetMap (Leaflet in a WebView) with catalog sites, my sites and dives. */
export const SiteMap = forwardRef<SiteMapHandle, Props>(function SiteMap(props, ref) {
  const web = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const html = useMemo(() => buildMapHtml({ chooseSite: props.chooseSite }), [props.chooseSite]);
  const { catalog, community, mySites, divePoints, siteDives, fit, initial, me, pick, pickMode, onPick, onAdopt, onAdoptCommunity, onReport, onOpenSite, onOpenDive } = props;
  const fitted = useRef(false);

  const post = useCallback((msg: object) => {
    if (!ready.current) return;
    web.current?.injectJavaScript(`window.__ss && window.__ss.receive(${JSON.stringify(msg)}); true;`);
  }, []);

  useImperativeHandle(ref, () => ({
    centerOn: (lat, lon, zoom) => post({ type: 'view', lat, lon, zoom }),
  }));

  const sendMine = useCallback(() => {
    post({
      type: 'mine',
      sites: (mySites ?? [])
        .filter((s) => s.lat !== null && s.lon !== null)
        .map((s) => ({ id: s.id, name: s.name, region: s.region, lat: s.lat, lon: s.lon, dives: s.diveCount, list: siteDives ? (siteDives.get(s.id) ?? []) : undefined })),
    });
  }, [mySites, siteDives, post]);

  const sendCommunity = useCallback(() => {
    post({ type: 'community', sites: (community ?? []).map((c) => ({ id: c.id, name: c.name, region: c.region ?? countryName(c.cc), lat: c.lat, lon: c.lon })) });
  }, [community, post]);

  useEffect(sendCommunity, [sendCommunity]);

  // Fit once, after the first data that has anything to show arrived on a ready map.
  const maybeFit = useCallback(() => {
    if (!fit || initial || fitted.current || !ready.current) return;
    if (!mySites?.some((s) => s.lat !== null) && !divePoints?.length) return;
    fitted.current = true;
    post({ type: 'fit' });
  }, [fit, initial, mySites, divePoints, post]);

  // Runs when the page says 'ready', with the current props (onMessage is fresh on every render).
  const sendAll = () => {
    getMeta('mapLayer')
      .then((name) => name && post({ type: 'layer', name }))
      .catch(() => {});
    if (pickMode) post({ type: 'pick', lat: pick?.lat ?? null, lon: pick?.lon ?? null });
    if (catalog) {
      post({ type: 'catalog', sites: catalogRows() });
    }
    sendMine();
    if (community?.length) sendCommunity();
    if (divePoints?.length) post({ type: 'dives', points: divePoints });
    if (me) post({ type: 'me', lat: me.lat, lon: me.lon, accuracy: me.accuracy });
    if (initial) post({ type: 'view', lat: initial.lat, lon: initial.lon, zoom: initial.zoom });
    maybeFit();
  };

  useEffect(() => {
    sendMine();
    maybeFit();
  }, [sendMine, maybeFit]);

  // Moje / Wszystkie: show or hide the world catalog without reloading the page.
  const firstCatalog = useRef(true);
  useEffect(() => {
    if (firstCatalog.current) {
      firstCatalog.current = false;
      return;
    }
    if (!ready.current) return;
    post({ type: 'catalog', sites: catalog ? catalogRows() : [] });
  }, [catalog, post]);

  useEffect(() => {
    if (me) post({ type: 'me', lat: me.lat, lon: me.lon, accuracy: me.accuracy });
  }, [me, post]);

  useEffect(() => {
    if (divePoints) post({ type: 'dives', points: divePoints });
    maybeFit();
  }, [divePoints, post, maybeFit]);

  const onMessage = (e: MessageEvent) => {
    let msg: { type: string; [k: string]: unknown };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'ready') {
      ready.current = true;
      sendAll();
    } else if (msg.type === 'picked') onPick?.(msg.lat as number, msg.lon as number);
    else if (msg.type === 'adopt') onAdopt?.(msg.id as string);
    else if (msg.type === 'adoptUser') onAdoptCommunity?.(msg.id as string);
    else if (msg.type === 'report') onReport?.(msg.id as string);
    else if (msg.type === 'layer') setMeta('mapLayer', msg.name as string).catch(() => {});
    else if (msg.type === 'tiles') diag('W', `Map tiles unavailable: ${msg.layer} (${msg.err} errors)`);
    else if (msg.type === 'open') onOpenSite?.(msg.id as number);
    else if (msg.type === 'openDive') onOpenDive?.(msg.id as number);
  };

  return (
    <View style={styles.wrap}>
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://safetystop.local/' }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        style={styles.web}
        onError={(e) => diag('W', `Map: ${e.nativeEvent.description}`)}
        onLoadStart={() => {
          ready.current = false;
          fitted.current = false;
        }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  web: { flex: 1, backgroundColor: colors.background },
});
