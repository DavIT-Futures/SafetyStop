/**
 * Bulk import from the user's own DiveCloud account (where DiverLog+ syncs).
 * The user logs in inside an in-app browser; the page is never given the
 * password by us. Two ways to get the dives, whichever the site uses:
 * - dive detail pages (label/value tables like the share pages): links are
 *   collected while browsing and then fetched with the logged-in session;
 * - JSON the site loads in the background (XHR/fetch), scanned for objects
 *   that look like dives (date + latitude/longitude).
 */
import { type DiveCloudDive, isDiveCloudPage, parseDiveCloud } from './divecloud';

export const DIVECLOUD_START = 'https://divecloud.net/login';

/** Runs before the site's own scripts: reports background JSON with positions. */
export const HOOK_JS = `(function(){
  if (window.__ssHooked) return; window.__ssHooked = true;
  function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e){} }
  function useful(t){ return typeof t === 'string' && t.length > 20 && t.length < 8000000 && /lat/i.test(t) && /(lon|lng)/i.test(t); }
  var OX = XMLHttpRequest.prototype.open, OS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(m, u){ this.__ssUrl = u; return OX.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function(){
    var x = this;
    x.addEventListener('load', function(){ try { var t = x.responseType === '' || x.responseType === 'text' ? x.responseText : (typeof x.response === 'string' ? x.response : JSON.stringify(x.response)); if (useful(t)) post({ type: 'json', url: String(x.__ssUrl), body: t }); } catch(e){} });
    return OS.apply(this, arguments);
  };
  if (window.fetch) {
    var of = window.fetch;
    window.fetch = function(input){
      return of.apply(this, arguments).then(function(r){
        try { r.clone().text().then(function(t){ if (useful(t)) post({ type: 'json', url: String(input && input.url || input), body: t }); }); } catch(e){}
        return r;
      });
    };
  }
  // DiveCloud's file list: each dive is a DiverLog+ .zxu file. Downloads go
  // through a hidden form; remember its fields when the user downloads one by hand.
  function formFields(f){ var o = {}; for (var i = 0; i < f.elements.length; i++) { var e = f.elements[i]; if (e.name) o[e.name] = e.value; } return o; }
  function captureForm(f){
    try {
      var action = f.action || '';
      if (!/download/i.test(action)) return;
      window.__ssForm = { action: action, fields: formFields(f) };
      post({ type: 'form', action: action, fields: Object.keys(window.__ssForm.fields) });
    } catch(e){}
  }
  var OSUB = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function(){ captureForm(this); return OSUB.apply(this, arguments); };
  document.addEventListener('submit', function(e){ captureForm(e.target); }, true);
  function unzip(buf){
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), out = [], eocd = -1;
    for (var i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error('zip'));
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), jobs = [];
    for (var k = 0; k < n; k++) {
      var method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      var name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      var start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = buf.subarray(start, start + size);
      (function(name, method, data){
        jobs.push(method === 0 ? Promise.resolve({ name: name, text: new TextDecoder().decode(data) })
          : new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(function(t){ return { name: name, text: t }; }));
      })(name, method, data);
    }
    return Promise.all(jobs);
  }
  function asFiles(r){
    return r.arrayBuffer().then(function(ab){
      var b = new Uint8Array(ab);
      if (b[0] === 0x50 && b[1] === 0x4b) return unzip(b);
      return [{ name: '', text: new TextDecoder().decode(b) }];
    });
  }
  function isZxu(files){ return files.some(function(f){ return /^\\s*FSH\\|/.test(f.text); }); }
  window.__ssDownloadItem = function(name, fpath){
    var base = location.origin, dir = (fpath || '').replace(/\\.\\.\\/images\\/?$/, '');
    var urls = dir ? [base + dir + name, base + dir.replace(/ALL\\/?$/, '') + name] : [];
    var i = 0;
    function viaForm(){
      var f = window.__ssForm;
      if (!f) { post({ type: 'zxu', name: name, error: 'noform' }); return; }
      var body = new URLSearchParams();
      for (var k in f.fields) body.append(k, k === 'ITEMS' ? name : f.fields[k]);
      fetch(f.action, { method: 'POST', credentials: 'include', body: body })
        .then(asFiles)
        .then(function(files){ post(isZxu(files) ? { type: 'zxu', name: name, via: 'form', files: files } : { type: 'zxu', name: name, error: 'form: ' + (files[0] ? files[0].text.slice(0, 80) : '') }); })
        .catch(function(e){ post({ type: 'zxu', name: name, error: 'form: ' + e }); });
    }
    (function next(){
      if (i >= urls.length) return viaForm();
      var u = urls[i++];
      fetch(u, { credentials: 'include' })
        .then(function(r){ if (!r.ok) throw new Error(String(r.status)); return asFiles(r); })
        .then(function(files){ if (isZxu(files)) post({ type: 'zxu', name: name, via: u, files: files }); else next(); })
        .catch(function(){ next(); });
    })();
  };
  window.__ssFetch = function(url){
    fetch(url, { credentials: 'include' })
      .then(function(r){ return r.text().then(function(t){ post({ type: 'fetched', url: url, status: r.status, html: t }); }); })
      .catch(function(e){ post({ type: 'fetched', url: url, status: 0, error: String(e) }); });
  };
})(); true;`;

/** Runs after every page load: reports the page (if it shows a dive) and its links. */
export const SCAN_JS = `(function(){
  try {
    var items = Array.prototype.slice.call(document.querySelectorAll('li[id^="DL7_"][name$=".zxu"], li[name$=".zxu"]')).map(function(li){
      return { name: li.getAttribute('name'), fpath: li.getAttribute('fpath'), manual: li.getAttribute('ismanualdive') === '1' };
    });
    if (items.length) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'files', url: location.href, items: items }));
    var html = document.documentElement.outerHTML;
    var links = Array.prototype.slice.call(document.querySelectorAll('a[href]')).map(function(a){ return a.href; });
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'page', url: location.href, title: document.title, html: /Latitude|PDC Model|Dive Date/i.test(html) ? html : null, links: links }));
  } catch(e){}
})(); true;`;

// Only ever read: anything that could change the account (delete, edit, share, …) is never opened.
const SKIP =
  /delete|remove|destroy|trash|edit|update|save|create|insert|add|upload|import|merge|move|copy|unshare|share(?!s\/[A-Za-z0-9]+$)|publish|send|invite|follow|like|logout|login|registration|sign.?up|password|forgot|account|setting|privacy|terms|facebook|twitter|instagram|mailto:|javascript:|\.(png|jpe?g|gif|pdf|css|js|ico|zip)(\?|$)/i;
const DIVE_HINT = /dive|log|shares\/|view|detail|record/i;
const LIST_HINT = /page|offset|start|p=\d|list|dives|logbook/i;

/** Links on DiveCloud worth fetching: dive pages and further list pages. */
export function candidateLinks(links: string[]): string[] {
  const out: string[] = [];
  for (const l of links) {
    let u: URL;
    try {
      u = new URL(l);
    } catch {
      continue;
    }
    if (!/(^|\.)divecloud\.net$/i.test(u.hostname)) continue;
    const href = u.origin + u.pathname + u.search;
    if (SKIP.test(href) || !(DIVE_HINT.test(href) || LIST_HINT.test(href))) continue;
    if (!out.includes(href)) out.push(href);
  }
  return out;
}

/** Links found inside fetched HTML (list pages with pagination). */
export function linksInHtml(html: string, base: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    try {
      out.push(new URL(m[1].replace(/&amp;/g, '&'), base).toString());
    } catch {
      // ignore
    }
  }
  return candidateLinks(out);
}

/** A dive from a detail page, or null if the page is something else. */
export function diveFromPage(html: string, url: string): DiveCloudDive | null {
  if (!isDiveCloudPage(html) && !/Latitude/i.test(html)) return null;
  try {
    return parseDiveCloud(html, url);
  } catch {
    return null;
  }
}

const pick = (o: Record<string, unknown>, re: RegExp) => {
  for (const [k, v] of Object.entries(o)) if (re.test(k) && v !== null && v !== '' && typeof v !== 'object') return v;
  return undefined;
};
const toNum = (v: unknown) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

function toWallTime(v: unknown, time?: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) {
    let [mo, d] = [Number(m[1]), Number(m[2])];
    if (mo > 12) [mo, d] = [d, mo];
    const p = (n: number) => String(n).padStart(2, '0');
    const t = m[4] ? `${p(Number(m[4]))}:${m[5]}` : /^\d{1,2}:\d{2}/.test(String(time ?? '')) ? String(time).slice(0, 5).padStart(5, '0') : '00:00';
    return `${m[3]}-${p(mo)}-${p(d)}T${t}:00`;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m && time !== undefined && /^\d{1,2}:\d{2}/.test(String(time))) return `${s}T${String(time).slice(0, 5).padStart(5, '0')}:00`;
  return null;
}

/** Finds dive-like objects (date + position) anywhere in a JSON document. */
export function divesFromJson(text: string, source: string): DiveCloudDive[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const out: DiveCloudDive[] = [];
  const walk = (node: unknown, depth: number) => {
    if (depth > 10 || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const x of node) walk(x, depth + 1);
      return;
    }
    const o = node as Record<string, unknown>;
    const lat = toNum(pick(o, /^(lat|latitude|gps_?lat|site_?lat)$/i));
    const lon = toNum(pick(o, /^(lon|lng|long|longitude|gps_?lon|gps_?lng|site_?lon)$/i));
    const at = toWallTime(pick(o, /^(dive_?date_?time|datetime|date_?time|start_?time|dive_?date|date)$/i), pick(o, /^(dive_?time|time|start)$/i));
    if (at && (lat !== null || pick(o, /site/i) !== undefined)) {
      const dur = pick(o, /^(elapsed|duration|dive_?duration|elapsed_?dive_?time|bottom_?time)$/i);
      const parts = String(dur ?? '').match(/\d+/g)?.map(Number) ?? [];
      const durationSec =
        parts.length >= 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 60 + parts[1] : parts.length === 1 ? (parts[0] > 300 ? parts[0] : parts[0] * 60) : null;
      out.push({
        at,
        durationSec,
        maxDepth: toNum(pick(o, /^(max_?depth|maxdepth|depth_?max)$/i)),
        siteName: (pick(o, /^(site_?name|dive_?site|location_?name|site|location)$/i) as string | undefined) ?? null,
        region: (pick(o, /^(country|country_?name)$/i) as string | undefined) ?? null,
        lat: lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? lat : null,
        lon: lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? lon : null,
        memo: (pick(o, /^(memo|notes?|dive_?memo|comment)$/i) as string | undefined) ?? null,
        pdcNumber: toNum(pick(o, /^(pdc_?dive_?(no|num|number|#)|dive_?(no|num|number))$/i)),
        model: null,
        source,
      });
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v, depth + 1);
  };
  walk(json, 0);
  return out;
}

/** Field names seen in an unknown JSON (for the diagnostics log, to extend the importer). */
export function jsonShape(text: string): string {
  try {
    const keys = new Set<string>();
    const walk = (n: unknown, d: number) => {
      if (d > 6 || !n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.slice(0, 3).forEach((x) => walk(x, d + 1));
      for (const [k, v] of Object.entries(n as object)) {
        keys.add(k);
        walk(v, d + 1);
      }
    };
    walk(JSON.parse(text), 0);
    return [...keys].slice(0, 60).join(',');
  } catch {
    return text.slice(0, 120);
  }
}

export type CloudFile = { name: string; fpath: string | null; manual: boolean };

/** "7168_209786_20261207094300_5.zxu" → serial, DiverLog+ time, dive number of the day. */
export function fileInfo(name: string): { serial: string | null; at: string | null; no: number | null } {
  const m = /^\d+_(\d+)_(\d{14})_(\d+)\.zxu$/i.exec(name);
  if (!m) return { serial: null, at: null, no: null };
  const t = m[2];
  return { serial: m[1], at: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:${t.slice(12, 14)}`, no: Number(m[3]) };
}
