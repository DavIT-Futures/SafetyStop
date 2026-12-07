import { colors } from '@/theme';

import { LEAFLET_CSS, LEAFLET_JS } from './vendor/leaflet';

/**
 * Self-contained Leaflet page for the WebView. Map tiles come from CARTO
 * (OpenStreetMap data); everything else is inline, so the page itself works
 * without a CDN. Talks to React Native with postMessage in both directions.
 */
export function buildMapHtml(): string {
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
  .btn.secondary { background: transparent; color: ${colors.accent}; border: 1px solid ${colors.border}; }
  .leaflet-control-attribution { background: rgba(6,20,31,0.7) !important; color: ${colors.muted} !important; font-size: 10px; }
  .leaflet-control-attribution a { color: ${colors.muted} !important; }
  .cl { background: rgba(46,196,182,0.25); border: 2px solid ${colors.accent}; border-radius: 50%; color: ${colors.text};
        font-weight: 700; font-size: 12px; display: flex; align-items: center; justify-content: center; }
  .pin { width: 26px; height: 26px; border-radius: 50% 50% 50% 0; background: ${colors.accent}; transform: rotate(-45deg);
         border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.5); }
  .hint { position: absolute; z-index: 1000; top: 10px; left: 50%; transform: translateX(-50%); background: rgba(14,36,51,0.92);
          color: ${colors.text}; padding: 8px 12px; border-radius: 10px; font: 13px -apple-system, Roboto, sans-serif; border: 1px solid ${colors.border}; display: none; }
</style>
</head><body>
<div id="map"></div>
<div id="hint" class="hint">Stuknij mapę, żeby wskazać miejsce</div>
<script>${LEAFLET_JS}</script>
<script>
(function () {
  var send = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var TYPES = { w: 'wrak', r: 'rafa', c: 'jaskinia', s: 'z brzegu' };

  var map = L.map('map', { zoomControl: false, worldCopyJump: true, attributionControl: true }).setView([15, 30], 2);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    subdomains: 'abcd', maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
  }).addTo(map);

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
  var me = null;
  var pickMarker = null;
  var picking = false;

  window.__ssSend = send;

  function catalogPopup(s) {
    var meta = [s[3], TYPES[s[4]], s[5] ? ('do ' + s[5] + ' m') : null, s[7] ? null : 'nieoznaczone jako miejsce nurkowe'].filter(Boolean).join(' · ');
    return '<b>' + esc(s[2]) + '</b><div class="meta">' + esc(meta) + '</div>' +
      (picking ? '<button class="btn" onclick="window.__ssPickAt(' + s[0] + ',' + s[1] + ')">Ustaw tutaj</button>'
               : '<button class="btn" onclick="window.__ssSend({type:\\'adopt\\',id:\\'' + esc(s[6]) + '\\'})">Dodaj do moich miejsc</button>');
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
          var m = L.circleMarker([s.lat, s.lon], { radius: 9, color: '${colors.background}', weight: 2, fillColor: '${colors.warning}', fillOpacity: 1 });
          m.bindPopup('<b>' + esc(s.name) + '</b><div class="meta">' + esc([s.region, s.dives + ' nurk.'].filter(Boolean).join(' · ')) + '</div>' +
            (picking ? '' : '<button class="btn" onclick="window.__ssSend({type:\\'open\\',id:' + s.id + '})">Szczegóły</button>'));
          mine.addLayer(m);
        });
      } else if (msg.type === 'dives') {
        dives.clearLayers();
        msg.points.forEach(function (p) {
          dives.addLayer(L.circleMarker([p.lat, p.lon], { radius: 4, color: '${colors.temp}', weight: 1, fillColor: '${colors.temp}', fillOpacity: 0.9 })
            .bindPopup('<b>' + esc(p.label) + '</b>'));
        });
      } else if (msg.type === 'me') {
        if (me) map.removeLayer(me);
        me = L.circleMarker([msg.lat, msg.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '${colors.info}', fillOpacity: 1 }).addTo(map);
      } else if (msg.type === 'view') {
        map.setView([msg.lat, msg.lon], msg.zoom || map.getZoom());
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
