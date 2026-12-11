import { tr } from '@/i18n';
import { colors, scheme } from '@/theme';

import { LEAFLET_CSS, LEAFLET_JS } from './vendor/leaflet';

/**
 * Self-contained Leaflet page for the WebView. Two keyless tile layers:
 * OpenStreetMap (darkened with a CSS filter to match the app) and Esri World
 * Imagery (satellite, shows reefs and atolls). If a layer keeps failing the
 * page switches to the other one. Everything else is inline, so the page works
 * without a CDN. Talks to React Native with postMessage in both directions.
 */
export function buildMapHtml(opts: { chooseSite?: boolean } = {}): string {
  const choose = opts.chooseSite ? tr('Wybierz to miejsce') : null;
  const T = {
    hint: tr('Stuknij mapę, żeby wskazać miejsce'),
    photos: tr('Zdjęcia'),
    map: tr('Mapa'),
    sat: tr('Satelita'),
    unavailable: tr('{layer} niedostępna, pokazuję {other}'),
    mapAcc: tr('mapę'),
    satAcc: tr('satelitę'),
    noTiles: tr('Brak podkładu mapy: sprawdź internet. Miejsca działają offline.'),
    wreck: tr('wrak'),
    reef: tr('rafa'),
    cave: tr('jaskinia'),
    shore: tr('z brzegu'),
    upTo: tr('do {depth} m'),
    notDiveSite: tr('nieoznaczone jako miejsce nurkowe'),
    setHere: tr('Ustaw tutaj'),
    adopt: choose ?? tr('Dodaj do moich miejsc'),
    dives: tr('{n} nurk.'),
    details: choose ?? tr('Szczegóły'),
    siteDetails: choose ?? tr('Szczegóły miejsca'),
    openDive: tr('Otwórz nurkowanie'),
    more: tr('i {n} więcej'),
    fromUser: tr('dodane przez użytkownika'),
    report: tr('Zgłoś'),
  };
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>${LEAFLET_CSS}</style>
<style>
  html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: ${colors.background}; }
  .leaflet-container { background: ${colors.background}; font: 14px -apple-system, Roboto, sans-serif; }
  .leaflet-popup-content-wrapper, .leaflet-popup-tip { background: ${colors.surface}; color: ${colors.text}; border: 1px solid ${colors.border}; }
  .leaflet-popup-content { margin: 12px 14px; min-width: 180px; }
  .leaflet-popup-content b { font-size: 15px; }
  .meta { color: ${colors.muted}; font-size: 12px; margin-top: 2px; }
  .btn { display: block; width: 100%; margin-top: 10px; padding: 9px; border: 0; border-radius: 8px; font-weight: 700; font-size: 14px;
         background: ${colors.accent}; color: ${colors.onAccent}; }
  .dl { display: block; width: 100%; text-align: left; margin-top: 6px; padding: 7px 8px; border: 1px solid ${colors.border}; border-radius: 8px;
        background: ${colors.surfaceAlt}; color: ${colors.text}; font-size: 13px; }
  .btn.secondary { background: transparent; color: ${colors.accent}; border: 1px solid ${colors.border}; }
  .leaflet-control-attribution { background: ${colors.overlay} !important; color: ${colors.muted} !important; font-size: 10px; }
  .leaflet-control-attribution a { color: ${colors.muted} !important; }
  .cl { background: rgba(46,196,182,0.25); border: 2px solid ${colors.accent}; border-radius: 50%; color: ${colors.text};
        font-weight: 700; font-size: 12px; display: flex; align-items: center; justify-content: center; }
  .pin { width: 26px; height: 26px; border-radius: 50% 50% 50% 0; background: ${colors.accent}; transform: rotate(-45deg);
         border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.5); }
  .me { width: 16px; height: 16px; border-radius: 50%; background: ${colors.info}; border: 3px solid #fff; box-sizing: border-box;
        box-shadow: 0 1px 5px rgba(0,0,0,0.45); position: relative; }
  .me::after { content: ''; position: absolute; left: -9px; top: -9px; width: 28px; height: 28px; border-radius: 50%;
               background: ${colors.info}; opacity: 0; animation: mePulse 2s ease-out infinite; }
  @keyframes mePulse { 0% { transform: scale(0.4); opacity: 0.5; } 100% { transform: scale(1.4); opacity: 0; } }
  .dark-tiles { filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.9) saturate(0.6); }
  .layer-btn { position: absolute; z-index: 1000; right: 10px; bottom: 26px; display: flex; gap: 6px; align-items: center;
               background: ${colors.overlay}; color: ${colors.text}; border: 1px solid ${colors.border}; border-radius: 10px;
               padding: 8px 12px; font: 600 13px -apple-system, Roboto, sans-serif; }
  .toast { position: absolute; z-index: 1000; left: 50%; bottom: 70px; transform: translateX(-50%); background: ${colors.overlay};
           color: ${colors.text}; padding: 8px 12px; border-radius: 10px; font: 13px -apple-system, Roboto, sans-serif;
           border: 1px solid ${colors.border}; display: none; text-align: center; max-width: 80%; }
  .hint { position: absolute; z-index: 1000; top: 10px; left: 50%; transform: translateX(-50%); background: ${colors.overlay};
          color: ${colors.text}; padding: 8px 12px; border-radius: 10px; font: 13px -apple-system, Roboto, sans-serif; border: 1px solid ${colors.border}; display: none; }
</style>
</head><body>
<div id="map"></div>
<div id="hint" class="hint">${T.hint}</div>
<button id="layerBtn" class="layer-btn" type="button"></button>
<div id="toast" class="toast"></div>
<script>${LEAFLET_JS}</script>
<script>
(function () {
  var send = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var T = ${JSON.stringify(T)};
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var TYPES = { w: T.wreck, r: T.reef, c: T.cave, s: T.shore };

  var map = L.map('map', { zoomControl: false, worldCopyJump: true, attributionControl: true }).setView([15, 30], 2);
  var OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  var LAYERS = {
    map: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, className: '${scheme === 'dark' ? 'dark-tiles' : ''}', attribution: OSM_ATTR
    }),
    sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, maxNativeZoom: 18, attribution: T.photos + ' &copy; Esri, Maxar, Earthstar Geographics'
    })
  };
  var LABEL = { map: T.sat, sat: T.map };
  var active = null;
  var stats = { map: { ok: 0, err: 0 }, sat: { ok: 0, err: 0 } };
  var btn = document.getElementById('layerBtn');
  function toast(text) {
    var t = document.getElementById('toast'); t.textContent = text; t.style.display = 'block';
    setTimeout(function () { t.style.display = 'none'; }, 4000);
  }
  function setLayer(name, silent) {
    if (!LAYERS[name] || name === active) return;
    if (active) map.removeLayer(LAYERS[active]);
    active = name;
    LAYERS[name].addTo(map);
    btn.innerHTML = (name === 'map' ? '&#127757; ' : '&#128506; ') + LABEL[name];
    if (!silent) send({ type: 'layer', name: name });
  }
  Object.keys(LAYERS).forEach(function (name) {
    LAYERS[name].on('tileload', function () { stats[name].ok++; });
    LAYERS[name].on('tileerror', function () {
      var st = stats[name]; st.err++;
      // A layer that never loaded a tile is unreachable (offline, blocked, or the provider changed its terms).
      if (st.ok === 0 && st.err === 6 && name === active) {
        var other = name === 'map' ? 'sat' : 'map';
        if (stats[other].err < 6) { setLayer(other, true); toast(T.unavailable.replace('{layer}', name === 'map' ? T.map : T.sat).replace('{other}', other === 'map' ? T.mapAcc : T.satAcc)); }
        else toast(T.noTiles);
        send({ type: 'tiles', layer: name, ok: st.ok, err: st.err });
      }
    });
  });
  btn.onclick = function () { setLayer(active === 'map' ? 'sat' : 'map'); };
  setLayer('map', true);

  var cluster = L.markerClusterGroup({
    chunkedLoading: true, showCoverageOnHover: false, maxClusterRadius: 45, spiderfyOnMaxZoom: true,
    iconCreateFunction: function (c) {
      var n = c.getChildCount(); var size = n < 10 ? 28 : n < 100 ? 34 : n < 1000 ? 40 : 46;
      return L.divIcon({ html: '<div class="cl" style="width:' + size + 'px;height:' + size + 'px">' + n + '</div>', className: '', iconSize: [size, size] });
    }
  });
  map.addLayer(cluster);
  var mine = L.layerGroup().addTo(map);
  var dives = L.layerGroup().addTo(map);
  var users = L.layerGroup().addTo(map);
  var me = null, meAcc = null;
  var pickMarker = null;
  var picking = false;

  window.__ssSend = send;

  function catalogPopup(s) {
    var meta = [s[3], TYPES[s[4]], s[5] ? T.upTo.replace('{depth}', s[5]) : null, s[7] ? null : T.notDiveSite].filter(Boolean).join(' · ');
    return '<b>' + esc(s[2]) + '</b><div class="meta">' + esc(meta) + '</div>' +
      (picking ? '<button class="btn" onclick="window.__ssPickAt(' + s[0] + ',' + s[1] + ')">' + esc(T.setHere) + '</button>'
               : '<button class="btn" onclick="window.__ssSend({type:\\'adopt\\',id:\\'' + esc(s[6]) + '\\'})">' + esc(T.adopt) + '</button>');
  }

  function setPick(lat, lon, silent) {
    if (!pickMarker) {
      var icon = L.divIcon({ html: '<div class="pin"></div>', className: '', iconSize: [32, 32], iconAnchor: [16, 34] });
      pickMarker = L.marker([lat, lon], { draggable: true, icon: icon }).addTo(map);
      pickMarker.on('dragend', function () { var p = pickMarker.getLatLng(); send({ type: 'picked', lat: p.lat, lon: p.lng }); });
    } else {
      pickMarker.setLatLng([lat, lon]);
    }
    if (!silent) send({ type: 'picked', lat: lat, lon: lon });
  }
  window.__ssPickAt = function (lat, lon) { map.closePopup(); setPick(lat, lon); };

  map.on('click', function (e) { if (picking) setPick(e.latlng.lat, e.latlng.lng); });

  window.__ss = {
    receive: function (msg) {
      if (msg.type === 'catalog') {
        cluster.clearLayers();
        var layers = [];
        for (var i = 0; i < msg.sites.length; i++) {
          (function (s) {
            var m = s[7]
              ? L.circleMarker([s[0], s[1]], { radius: 6, color: '${colors.accent}', weight: 1.5, fillColor: '${colors.surfaceAlt}', fillOpacity: 0.95 })
              : L.circleMarker([s[0], s[1]], { radius: 4, color: '${colors.muted}', weight: 1, fillColor: '${colors.surface}', fillOpacity: 0.8 });
            m.bindPopup(function () { return catalogPopup(s); });
            layers.push(m);
          })(msg.sites[i]);
        }
        cluster.addLayers(layers);
      } else if (msg.type === 'mine') {
        mine.clearLayers();
        msg.sites.forEach(function (s) {
          var m = L.circleMarker([s.lat, s.lon], s.dives || !s.list
            ? { radius: 9, color: '${colors.background}', weight: 2, fillColor: '${colors.warning}', fillOpacity: 1 }
            : { radius: 6, color: '${colors.warning}', weight: 2, fillColor: '${colors.surface}', fillOpacity: 1 });
          // With a list of dives (full dive map) each one opens; otherwise only the site details.
          var list = (s.list || []).slice(0, 5).map(function (d) {
            return '<button class="dl" onclick="window.__ssSend({type:\\'openDive\\',id:' + Number(d.id) + '})">' + esc(d.label) + '</button>';
          }).join('') + (s.list && s.list.length > 5 ? '<div class="meta">' + esc(T.more.replace('{n}', s.list.length - 5)) + '</div>' : '');
          m.bindPopup('<b>' + esc(s.name) + '</b><div class="meta">' + esc([s.region, T.dives.replace('{n}', s.dives)].filter(Boolean).join(' · ')) + '</div>' + list +
            (picking ? '' : '<button class="btn' + (s.list && s.list.length ? ' secondary' : '') + '" onclick="window.__ssSend({type:\\'open\\',id:' + s.id + '})">' + esc(s.list ? T.siteDetails : T.details) + '</button>'));
          mine.addLayer(m);
        });
      } else if (msg.type === 'community') {
        users.clearLayers();
        msg.sites.forEach(function (s) {
          var id = esc(s.id);
          users.addLayer(L.circleMarker([s.lat, s.lon], { radius: 7, color: '${colors.surface}', weight: 2, fillColor: '${colors.dive}', fillOpacity: 0.95 })
            .bindPopup('<b>' + esc(s.name) + '</b><div class="meta">' + esc([s.region, T.fromUser].filter(Boolean).join(' · ')) + '</div>' +
              (picking ? '<button class="btn" onclick="window.__ssPickAt(' + s.lat + ',' + s.lon + ')">' + esc(T.setHere) + '</button>'
                       : '<button class="btn" onclick="window.__ssSend({type:\\'adoptUser\\',id:\\'' + id + '\\'})">' + esc(T.adopt) + '</button>' +
                         '<button class="btn secondary" onclick="window.__ssSend({type:\\'report\\',id:\\'' + id + '\\'})">' + esc(T.report) + '</button>')));
        });
      } else if (msg.type === 'dives') {
        dives.clearLayers();
        msg.points.forEach(function (p) {
          dives.addLayer(L.circleMarker([p.lat, p.lon], { radius: 4, color: '${colors.temp}', weight: 1, fillColor: '${colors.temp}', fillOpacity: 0.9 })
            .bindPopup('<b>' + esc(p.label) + '</b>' +
              (p.id ? '<button class="btn" onclick="window.__ssSend({type:\\'openDive\\',id:' + Number(p.id) + '})">' + esc(T.openDive) + '</button>' : '')));
        });
      } else if (msg.type === 'me') {
        // Blue "you are here" dot with an accuracy circle; moved, not recreated, on later fixes.
        var ll = [msg.lat, msg.lon];
        var acc = msg.accuracy > 0 && msg.accuracy < 20000 ? msg.accuracy : 0;
        if (!meAcc) meAcc = L.circle(ll, { radius: acc, color: '${colors.info}', weight: 1, opacity: 0.5, fillColor: '${colors.info}', fillOpacity: 0.12, interactive: false }).addTo(map);
        else meAcc.setLatLng(ll).setRadius(acc);
        meAcc.setStyle({ opacity: acc ? 0.5 : 0, fillOpacity: acc ? 0.12 : 0 });
        if (!me) me = L.marker(ll, { icon: L.divIcon({ html: '<div class="me"></div>', className: '', iconSize: [16, 16], iconAnchor: [8, 8] }),
                                     interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(map);
        else me.setLatLng(ll);
      } else if (msg.type === 'fit') {
        // Zoom out just enough to show all my sites and dives.
        var b = L.latLngBounds([]);
        mine.eachLayer(function (l) { b.extend(l.getLatLng()); });
        dives.eachLayer(function (l) { b.extend(l.getLatLng()); });
        if (b.isValid()) map.fitBounds(b, { padding: [40, 40], maxZoom: 11 });
      } else if (msg.type === 'view') {
        map.setView([msg.lat, msg.lon], msg.zoom || map.getZoom());
      } else if (msg.type === 'layer') {
        setLayer(msg.name, true);
      } else if (msg.type === 'pick') {
        picking = true;
        document.getElementById('hint').style.display = 'block';
        if (msg.lat != null) setPick(msg.lat, msg.lon, true);
      }
    }
  };
  send({ type: 'ready' });
})();
</script>
</body></html>`;
}
