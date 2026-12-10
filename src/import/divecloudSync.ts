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

/**
 * Runs before the site's own scripts. Reports background JSON with positions,
 * and learns how the site downloads a dive file (form, XHR, fetch, link,
 * window.open or iframe) when the user downloads one by hand, so the same
 * request can be repeated for every other file.
 */
export const HOOK_JS = String.raw`(function(){
  if (window.__ssHooked) return; window.__ssHooked = true;
  function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch(e){} }
  function useful(t){ return typeof t === 'string' && t.length > 20 && t.length < 8000000 && /lat/i.test(t) && /(lon|lng)/i.test(t); }
  function isDl(s){ s = String(s || ''); return /download|\.zxu|\.zip|dlog|getfile|export|attachment/i.test(s) && !/preview|thumb|detail|\.(png|jpe?g|gif)(\?|$)/i.test(s); }
  function ser(b){
    try {
      if (b == null) return '';
      if (typeof b === 'string') return b;
      if (b instanceof URLSearchParams) return b.toString();
      if (typeof FormData !== 'undefined' && b instanceof FormData) { var u = new URLSearchParams(); b.forEach(function(v, k){ u.append(k, String(v)); }); return u.toString(); }
    } catch(e){}
    return '';
  }
  function learn(kind, method, url, body){
    if (!isDl(url) && !isDl(body)) return;
    var abs; try { abs = new URL(url, location.href).toString(); } catch(e){ abs = String(url); }
    // A request already found not to be the file download is not learned again.
    if (window.__ssBad && window.__ssBad[(method || 'GET').toUpperCase() + ' ' + abs.split('?')[0]]) return;
    window.__ssDl = { kind: kind, method: (method || 'GET').toUpperCase(), url: abs, body: body || '' };
    post({ type: 'net', kind: kind, method: window.__ssDl.method, url: abs, body: String(body || '').slice(0, 400) });
  }
  var OX = XMLHttpRequest.prototype.open, OS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(m, u){ this.__ssUrl = u; this.__ssMethod = m; return OX.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function(body){
    var x = this;
    try { learn('xhr', x.__ssMethod, x.__ssUrl, ser(body)); } catch(e){}
    x.addEventListener('load', function(){ try { var t = x.responseType === '' || x.responseType === 'text' ? x.responseText : (typeof x.response === 'string' ? x.response : ''); if (useful(t)) post({ type: 'json', url: String(x.__ssUrl), body: t }); } catch(e){} });
    return OS.apply(this, arguments);
  };
  if (window.fetch) {
    var of = window.fetch;
    window.__ssRawFetch = of;
    window.fetch = function(input, init){
      try { if (!window.__ssSelf) learn('fetch', init && init.method, input && input.url || input, ser(init && init.body)); } catch(e){}
      return of.apply(this, arguments).then(function(r){
        try { r.clone().text().then(function(t){ if (useful(t)) post({ type: 'json', url: String(input && input.url || input), body: t }); }); } catch(e){}
        return r;
      });
    };
  }
  var OOPEN = window.open;
  window.open = function(u){ try { learn('open', 'GET', u, ''); } catch(e){} return OOPEN.apply(this, arguments); };
  document.addEventListener('click', function(e){
    try { var a = e.target && e.target.closest && e.target.closest('a[href]'); if (a) learn('link', 'GET', a.href, ''); } catch(err){}
  }, true);
  try {
    var desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', { configurable: true, get: function(){ return desc.get.call(this); }, set: function(v){ try { learn('iframe', 'GET', v, ''); } catch(e){} return desc.set.call(this, v); } });
  } catch(e){}
  function formFields(f){ var u = new URLSearchParams(); for (var i = 0; i < f.elements.length; i++) { var e = f.elements[i]; if (e.name) u.append(e.name, e.value); } return u.toString(); }
  function captureForm(f){ try { learn('form', f.method || 'GET', f.action || location.href, formFields(f)); } catch(e){} }
  var OSUB = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function(){ captureForm(this); return OSUB.apply(this, arguments); };
  document.addEventListener('submit', function(e){ captureForm(e.target); }, true);

  function unzip(buf){
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), eocd = -1;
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
  function isZxu(files){ return files.some(function(f){ return /^\s*FSH\|/.test(f.text); }); }
  function rawFetch(url, init){ window.__ssSelf = true; try { return (window.__ssRawFetch || fetch)(url, init); } finally { window.__ssSelf = false; } }
  function send(req){
    var init = { method: req.method, credentials: 'include' };
    var url = req.url;
    if (req.method === 'GET') { if (req.body) url += (url.indexOf('?') < 0 ? '?' : '&') + req.body; }
    else { init.body = req.body; init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' }; }
    return rawFetch(url, init).then(function(r){ if (!r.ok) throw new Error('HTTP ' + r.status); return asFiles(r); });
  }
  // Identifiers of a file in the list: file name, its id without .zxu, the row id.
  function ids(li){ var n = li.getAttribute('name') || ''; return [n, n.replace(/\.zxu$/i, ''), li.getAttribute('duid') || '', li.id || ''].filter(function(x){ return x; }); }
  function rows(){ return Array.prototype.slice.call(document.querySelectorAll('li[name$=".zxu"]')); }
  /** The learned download request, rewritten for another file. */
  function requestFor(name){
    var t = window.__ssDl; if (!t) return null;
    var target = rows().filter(function(li){ return li.getAttribute('name') === name; })[0];
    if (!target) return null;
    var text = t.url + '\n' + t.body, tid = ids(target);
    var all = rows();
    for (var i = 0; i < all.length; i++) {
      var sid = ids(all[i]);
      for (var j = 0; j < sid.length; j++) {
        if (sid[j].length > 3 && text.indexOf(sid[j]) >= 0) {
          var rep = function(s){ return s.split(sid[j]).join(tid[j]).split(encodeURIComponent(sid[j])).join(encodeURIComponent(tid[j])); };
          return { method: t.method, url: rep(t.url), body: rep(t.body) };
        }
      }
    }
    return null;
  }
  window.__ssFetchFile = function(url){
    window.__ssDl = window.__ssDl || { kind: 'nav', method: 'GET', url: url, body: '' };
    send({ method: 'GET', url: url, body: '' })
      .then(function(files){ post({ type: 'zxu', name: '', via: 'nav', files: files }); })
      .catch(function(e){ post({ type: 'zxu', name: '', error: 'nav: ' + e }); });
  };
  // Which way of downloading worked (index of a direct URL, or 'learned'): tried first for the next files.
  var way = null;
  /** One dive file: resolves { name, via, files } or { name, error }. */
  function dl(name, fpath){
    var base = location.origin, dir = (fpath || '').replace(/\.\.\/images\/?$/, '');
    var urls = dir ? [base + dir + name, base + dir.replace(/ALL\/?$/, '') + name] : [];
    var tried = [];
    function viaLearned(){
      var t = window.__ssDl;
      var req = requestFor(name);
      if (!req) return Promise.resolve({ name: name, stop: true, error: (t ? 'notemplate ' + t.kind + ' ' + t.method + ' ' + t.url : 'noform') + ' | ' + tried.join(' ; ') });
      var kind = t.kind;
      function bad(detail){
        // Never worked yet: the request learned from the page is not the file download (some other call of the site).
        // Forget it and ask for one download by hand, instead of failing every file the same way.
        if (way !== 'learned') { window.__ssBad = window.__ssBad || {}; window.__ssBad[t.method + ' ' + String(t.url).split('?')[0]] = 1; window.__ssDl = null; return { name: name, stop: true, error: 'wrong template ' + kind + ' ' + req.method + ' ' + req.url + ' ' + String(req.body).slice(0, 200) + ' → ' + detail + ' | ' + tried.join(' ; ') }; }
        return { name: name, error: kind + ': ' + detail };
      }
      return send(req)
        .then(function(files){ if (isZxu(files)) { way = 'learned'; return { name: name, via: kind, files: files }; } return bad(files[0] ? files[0].text.slice(0, 160).replace(/\s+/g, ' ') : 'empty'); })
        .catch(function(e){ return bad(String(e)); });
    }
    function direct(i){
      return rawFetch(urls[i], { credentials: 'include' })
        .then(function(r){ if (!r.ok) throw new Error(String(r.status)); return asFiles(r); })
        .then(function(files){ if (!isZxu(files)) throw new Error('not zxu: ' + (files[0] ? files[0].text.slice(0, 60).replace(/\s+/g, ' ') : '')); way = i; return { name: name, via: urls[i], files: files }; })
        .catch(function(e){ tried.push(urls[i] + ' → ' + (e && e.message || e)); throw e; });
    }
    // The site's own download (as its Options → Download does): download.py with the session the page holds.
    function site(){
      var w = window;
      if (!w.strSessionId || !w.strUserId) return Promise.reject(new Error('no session'));
      var li = rows().filter(function(x){ return x.getAttribute('name') === name; })[0];
      var duid = (li && li.getAttribute('duid')) || name.replace(/\.zxu$/i, '');
      var folder = (w.arrPathMapping && w.arrPathMapping.length ? w.arrPathMapping : ['ALL']).join('/');
      var u = location.origin + '/download.py?FOLDER=' + folder + '&DUID=' + duid + '&FILENAME=' + duid + '.zxu&EML=' + w.strUserId + '&SESSION=' + w.strSessionId + '&DEVICE_ID=' + (w.strDeviceId || '');
      return rawFetch(u, { credentials: 'include' })
        .then(function(r){ if (!r.ok) throw new Error(String(r.status)); return asFiles(r); })
        .then(function(files){ if (!isZxu(files)) throw new Error('not zxu: ' + (files[0] ? files[0].text.slice(0, 80).replace(/\s+/g, ' ') : '')); way = 'site'; return { name: name, via: 'download.py', files: files }; })
        .catch(function(e){ tried.push('download.py → ' + (e && e.message || e)); throw e; });
    }
    var order = [];
    if (typeof way === 'number' && way < urls.length) order.push(way);
    if (way !== 'learned' && way !== 'site') for (var k = 0; k < urls.length; k++) if (order.indexOf(k) < 0) order.push(k);
    var p = way === 'learned' ? Promise.reject(new Error('start')) : site();
    order.forEach(function(i){ p = p.catch(function(){ return direct(i); }); });
    return p.catch(function(){ return viaLearned(); });
  }
  window.__ssDownloadItem = function(name, fpath){
    dl(name, fpath).then(function(r){ post(Object.assign({ type: 'zxu' }, r)); });
  };
  /** Downloads many files, a few at a time; stops (and reports what is left) when the site's download form is needed first. */
  window.__ssDownloadAll = function(items, limit){
    var queue = items.slice(), active = 0, stopped = false, left = [];
    function finish(){ if (active === 0 && (stopped || !queue.length)) post({ type: 'zxuEnd', stopped: stopped, left: left.concat(queue.map(function(x){ return x.name; })) }); }
    function pump(){
      while (!stopped && active < limit && queue.length) {
        var it = queue.shift(); active++;
        dl(it.name, it.fpath).then(function(r){
          active--;
          if (r.stop) { if (!stopped) post({ type: 'dlerr', name: r.name, error: r.error }); stopped = true; left.push(r.name); }
          else post(Object.assign({ type: 'zxu' }, r));
          pump(); finish();
        });
      }
    }
    if (!queue.length) return finish();
    pump();
  };
  /**
   * "Download all": the files the app already knows plus every file row on the
   * page right now (the list may have been loaded after the page itself).
   */
  window.__ssStartAll = function(known, limit){
    var seen = {}, all = [];
    function addItem(it){ if (it && it.name && !seen[it.name]) { seen[it.name] = 1; all.push(it); } }
    (known || []).forEach(addItem);
    rows().forEach(function(li){ addItem({ name: li.getAttribute('name'), fpath: li.getAttribute('fpath') || '', manual: li.getAttribute('ismanualdive') === '1' }); });
    if (!all.length) return post({ type: 'zxuNone' });
    post({ type: 'zxuStart', items: all });
    window.__ssDownloadAll(all, limit);
  };
  // Login: what the user types is reported (kept on the phone after a successful login), and can be filled in next time.
  document.addEventListener('input', function(e){
    var t = e.target; if (!t || (t.id !== 'EML' && t.id !== 'PASS')) return;
    var em = document.getElementById('EML'), pw = document.getElementById('PASS');
    if (em && pw && em.value && pw.value) post({ type: 'cred', email: em.value, password: pw.value });
  }, true);
  window.__ssLogin = function(email, password){
    var em = document.getElementById('EML'), pw = document.getElementById('PASS');
    if (!em || !pw) return false;
    em.value = email; pw.value = password;
    // The login page has no form: Enter in the password field calls its checkReg().
    if (typeof window.checkReg === 'function') { window.checkReg(); return true; }
    if (window.jQuery) { window.jQuery(pw).trigger(window.jQuery.Event('keypress', { which: 13, keyCode: 13 })); return true; }
    var f = pw.form, b = f && f.querySelector('[type=submit]');
    if (b) b.click(); else if (f && f.requestSubmit) f.requestSubmit(); else if (f) f.submit();
    return true;
  };
  // The file list is loaded after the page itself: report it when it appears or changes.
  var lastRows = -1;
  setInterval(function(){
    var r = rows(); if (r.length === lastRows) return; lastRows = r.length;
    if (r.length) post({ type: 'files', url: location.href, items: r.map(function(li){ return { name: li.getAttribute('name'), fpath: li.getAttribute('fpath'), manual: li.getAttribute('ismanualdive') === '1' }; }) });
  }, 1000);
  window.__ssFetch = function(url){
    rawFetch(url, { credentials: 'include' })
      .then(function(r){ return r.text().then(function(t){ post({ type: 'fetched', url: url, status: r.status, html: t }); }); })
      .catch(function(e){ post({ type: 'fetched', url: url, status: 0, error: String(e) }); });
  };
})(); true;`;

/** URLs that look like a file download (stopped in the WebView and fetched by the app instead). */
export const isDownloadUrl = (url: string) => /download|\.zxu(\?|$)|\.zip(\?|$)|getfile|attachment/i.test(url) && !/login|logout|#/i.test(url);

/** Runs after every page load: reports the page (if it shows a dive) and its links. */
export const SCAN_JS = `(function(){
  try {
    var items = Array.prototype.slice.call(document.querySelectorAll('li[id^="DL7_"][name$=".zxu"], li[name$=".zxu"]')).map(function(li){
      return { name: li.getAttribute('name'), fpath: li.getAttribute('fpath'), manual: li.getAttribute('ismanualdive') === '1' };
    });
    if (items.length) {
      var first = document.querySelector('li[name$=".zxu"]');
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'files', url: location.href, items: items, sample: first ? first.outerHTML.slice(0, 1200) : '' }));
    }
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
