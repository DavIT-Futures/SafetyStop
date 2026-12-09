#!/usr/bin/env node
/**
 * Builds the project website (GitHub Pages) into site/:
 * features, how it works, and the version history from src/data/changelog.json
 * with every git commit grouped under the release that shipped it.
 *
 *   node scripts/build_site.mjs [outDir]
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'site';
const REPO = 'https://github.com/DavIT-Futures/SafetyStop';

const changelog = JSON.parse(readFileSync('src/data/changelog.json', 'utf8'));
const sites = JSON.parse(readFileSync('src/data/diveSites.json', 'utf8'));
const computers = JSON.parse(readFileSync('src/data/computers.json', 'utf8'));
const APK = `${REPO}/releases/latest/download/SafetyStop.apk`;
const latestBuild = changelog.releases.find((r) => r.kind === 'build');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MONTHS = {
  pl: ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

// ---- Commits, grouped by release -------------------------------------------
let commits = [];
try {
  commits = execSync("git log --reverse --format='%H%x09%h%x09%ad%x09%an%x09%s' --date=format:'%Y-%m-%d %H:%M'", { encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, short, when, author, subject] = line.split('\t');
      return { hash, short, when, author, subject };
    });
} catch {
  console.warn('git log unavailable: building without commits');
}

const releases = changelog.releases.map((r) => ({ ...r, gitCommits: [] }));
const byShort = new Map();
for (const r of releases) for (const c of r.commits) byShort.set(c, r);
const newest = releases.find((r) => r.version === changelog.current) ?? releases[0];
let lastAssigned = null;
for (const c of commits) {
  const r = byShort.get(c.short) ?? [...byShort.entries()].find(([k]) => c.hash.startsWith(k))?.[1];
  if (r) {
    r.gitCommits.push(c);
    lastAssigned = r;
  } else {
    // Not listed yet: belongs to the release in progress (newest).
    (lastAssigned && releases.indexOf(lastAssigned) < releases.indexOf(newest) ? lastAssigned : newest).gitCommits.push(c);
  }
}

const clean = (subject) => subject.replace(/\s*\[(build|update|sites|release|supabase)\]/g, '');

/** The whole page in one language ('pl' at /, 'en' at /en/). */
function page(lang) {
const T = (pl, en) => (lang === 'en' ? en : pl);
const base = lang === 'en' ? '../' : '';
const fmt = (n) => n.toLocaleString(lang === 'en' ? 'en-GB' : 'pl-PL');
const date = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return lang === 'en' ? `${d} ${MONTHS.en[m - 1]} ${y}` : `${d} ${MONTHS.pl[m - 1]} ${y}`;
};
const tagLabel = (subject) => {
  const tags = [];
  if (subject.includes('[build]')) tags.push('<span class="tag build">build APK</span>');
  if (subject.includes('[update]')) tags.push(`<span class="tag update">${T('aktualizacja', 'update')}</span>`);
  if (subject.includes('[sites]')) tags.push(`<span class="tag sites">${T('baza miejsc', 'site database')}</span>`);
  return tags.join('');
};

// ---- Sections ----------------------------------------------------------------
const FEATURES = [
  ['bt', T('Zgrywanie przez Bluetooth', 'Bluetooth download'), T(`${computers.count} modeli: Aqualung, Shearwater, Suunto, Mares, Scubapro, Cressi i inne. Parowanie raz, potem tylko nowe nurkowania.`, `${computers.count} models: Aqualung, Shearwater, Suunto, Mares, Scubapro, Cressi and more. Pair once, then only new dives come over.`)],
  ['profile', T('Profil i prędkość wynurzania', 'Profile and ascent rate'), T('Wykres głębokości z odcinkami za szybkiego wynurzania (limit 9/18 m/min), alarmami komputera i strefą 3–6 m.', 'Depth chart with too-fast ascent segments (9/18 m/min limit), computer alarms and the 3–6 m zone.')],
  ['globe', T(`${fmt(sites.sites.length)} miejsc nurkowych`, `${fmt(sites.sites.length)} dive sites`), T('Wbudowana baza świata z OpenStreetMap i GeoNames: działa offline. W zakładce Miejsca przełączasz Moje / Wszystkie.', 'Built-in world database from OpenStreetMap and GeoNames that works offline. Switch between Mine and All in the Sites tab.')],
  ['pin', T('GPS i podpowiedzi miejsc', 'GPS and site suggestions'), T('Położenie telefonu przy zgrywaniu, ze zdjęcia, z łodzi albo z DiverLog+. Miejsca bez GPS znajdzie po nazwie.', 'Phone location during the download, from a photo, from the boat or from DiverLog+. Sites without GPS are found by name.')],
  ['import', T('Import z DiverLog+', 'Import from DiverLog+'), T('Logujesz się do DiveCloud w aplikacji i jednym stuknięciem pobierasz wszystkie nurkowania: godzinę z telefonu, GPS, miejsca i notatki.', 'Sign in to DiveCloud inside the app and get all your dives with one tap: phone time, GPS, sites and notes.')],
  ['drive', T('Kopia na Dysku Google', 'Google Drive backup'), T('Logowanie kontem Google i codzienna kopia logbooka w widocznym folderze „SafetyStop” na Twoim Dysku. Nowy telefon? Zaloguj się i przywróć.', 'Sign in with Google and get a daily logbook backup in a visible "SafetyStop" folder on your Drive. New phone? Sign in and restore.')],
  ['dup', T('Duplikaty i dwie godziny', 'Duplicates and two clocks'), T('Wykrywa to samo nurkowanie zapisane dwa razy po profilu, nie po dacie. Zegarek i telefon mają osobne godziny, a Ty wybierasz prawdziwą.', 'Finds the same dive saved twice by its profile, not by its date. The watch and phone times are stored separately and you pick the right one.')],
  ['people', T('Grupy ze znajomymi', 'Groups with friends'), T('Wspólna baza miejsc z ekipą, z którą nurkujesz. Zapraszasz kodem albo linkiem, sam wybierasz, co udostępniasz, a miejsca bez GPS dostają pozycję od znajomych.', 'One site database with the people you dive with. Invite with a code or link, choose what you share, and your sites without GPS get positions from friends.')],
  ['map', T('Mapa i satelita', 'Map and satellite'), T('OpenStreetMap i zdjęcia satelitarne raf, klastry tysięcy miejsc, Twoje miejsca i wybór punktu jednym stuknięciem.', 'OpenStreetMap and satellite imagery of reefs, clusters of thousands of sites, your own sites and picking a point with one tap.')],
  ['plane', T('Nie leć przed…', 'Don\'t fly before…'), T('Odliczanie do bezpiecznego lotu po nurkowaniach według minimalnych przerw DAN.', 'Countdown to a safe flight after diving, based on the DAN minimum intervals.')],
  ['stats', T('Mój świat i statystyki', 'My world and statistics'), T('Mapa świata z odwiedzonymi krajami i miejscami, wykresy nurkowań w czasie, głębokości, długości i temperatury wody, rekordy i bieżący wyjazd.', 'A world map of the countries and places you dived, charts of dives over time, depth, length and water temperature, records and the current trip.')],
  ['share', T('Karta nurkowania i PDF', 'Dive card and PDF'), T('Obrazek nurkowania z profilem i przystankiem 5 m do wysłania znajomym oraz logbook w PDF z polem na podpis partnera albo pieczątkę centrum.', 'A dive picture with the profile and the 5 m stop to send to friends, and a logbook PDF with a box for your buddy\'s signature or the dive centre\'s stamp.')],
  ['lang', T('Polski i angielski, jasny i ciemny', 'Polish and English, light and dark'), T('Język i motyw zmieniasz w Więcej → Ustawienia. Domyślnie jasny motyw i język telefonu.', 'Change the language and theme in More → Settings. Light theme and the phone\'s language by default.')],
  ['cloud', T('Aktualizacje w tle', 'Background updates'), T('Nowe funkcje przychodzą bez reinstalacji, z banerem u góry aplikacji. Nowy APK tylko przy zmianach natywnych.', 'New features arrive without reinstalling, with a banner at the top of the app. A new APK only for native changes.')],
];
const ICONS = {
  bt: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
  profile: '<path d="M2 4h3l4 12h4l3-5h2l1-3h3"/><path d="M2 20h20" opacity=".4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
  pin: '<path d="M12 22s7-7.2 7-12a7 7 0 10-14 0c0 4.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  plane: '<path d="M10.5 21l2-6.5L20 12l-7.5-2.5-2-6.5h-1l.5 6.5L4 11l-1-2H2l1 3-1 3h1l1-2 6 1.5-.5 6.5z"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  photo: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
  pulse: '<path d="M2 12h4l3-8 4 16 3-8h6"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
  drive: '<path d="M8 3h8l6 11-4 7H6l-4-7z"/><path d="M8 3l6 11H22M16 3L6 21M2 14h12"/>',
  dup: '<rect x="3" y="7" width="12" height="12" rx="2"/><path d="M9 7V5a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2h-4"/>',
  lang: '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 7-6 8"/><path d="M13 21l4-10 4 10M14.5 17.5h5"/>',
  share: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><circle cx="17" cy="9" r="2.8"/><path d="M15.5 14.2A5.5 5.5 0 0121.5 20"/>',
  cloud: '<path d="M7 18a5 5 0 01-.5-10A6 6 0 0118 9a4.5 4.5 0 01-1 9H7z"/><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

const featureCards = FEATURES.map(([k, t, d]) => `<div class="card feature"><div class="ficon">${icon(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('\n');

const releaseHtml = releases
  .map((r) => {
    const kind = r.kind === 'build' ? `<span class="tag build">${T('nowy APK', 'new APK')}${r.build ? ` · build ${r.build}` : ''}</span>` : `<span class="tag update">${T('aktualizacja w tle', 'background update')}</span>`;
    const current = r.version === changelog.current ? `<span class="tag current">${T('aktualna', 'current')}</span>` : '';
    const title = lang === 'en' && r.title_en ? r.title_en : r.title;
    const features = lang === 'en' && r.features_en ? r.features_en : r.features;
    const plOnly = lang === 'en' && !r.features_en ? ' lang="pl"' : '';
    const commitList = r.gitCommits.length
      ? `<details><summary>${r.gitCommits.length} ${lang === 'en' ? (r.gitCommits.length === 1 ? 'commit' : 'commits') : r.gitCommits.length === 1 ? 'commit' : r.gitCommits.length < 5 ? 'commity' : 'commitów'}</summary><ul class="commits">${r.gitCommits
          .slice()
          .reverse()
          .map(
            (c) =>
              `<li><a href="${REPO}/commit/${c.hash}"><code>${c.short}</code></a> <span class="when">${esc(c.when)}</span> ${esc(clean(c.subject))} ${tagLabel(c.subject)}${c.author.includes('[bot]') ? '<span class="tag bot">bot</span>' : ''}</li>`,
          )
          .join('')}</ul></details>`
      : '';
    return `<article class="release" id="v${esc(r.version)}">
  <div class="dot"></div>
  <div class="card">
    <div class="rhead"><h3>${esc(r.version)}</h3>${kind}${current}<span class="rdate">${date(r.date)}</span></div>
    <p class="rtitle"${plOnly}>${esc(title)}</p>
    <ul class="rfeat"${plOnly}>${features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    ${commitList}
  </div>
</article>`;
  })
  .join('\n');

const ST = {
  tested: [T('działa', 'works'), 'ok'],
  expected: [T('powinien działać', 'should work'), 'exp'],
  experimental: [T('eksperymentalnie', 'experimental'), 'wip'],
  unsupported: [T('jeszcze nie', 'not yet'), 'no'],
};
const statusCount = (st) => computers.vendors.reduce((n, v) => n + v.models.filter((m) => m.status === st).length, 0);
const computersHtml = computers.vendors
  .map((v) => `<div class="card vendor"><h4>${esc(v.vendor)} <span class="note">${v.models.length}</span></h4><div class="models">${v.models
    .map((m) => `<span class="model ${ST[m.status][1]}" title="${ST[m.status][0]}">${esc(m.name)}</span>`)
    .join('')}</div></div>`)
  .join('\n');

// Decorative dive profile for the hero.
const heroProfile = `<svg class="profile" viewBox="0 0 600 240" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2EC4B6" stop-opacity=".35"/><stop offset="1" stop-color="#2EC4B6" stop-opacity="0"/></linearGradient></defs>
  <rect x="0" y="52" width="600" height="34" fill="#FFB020" opacity=".08"/>
  <path d="M0 20 L60 20 L120 190 L250 205 L330 180 L400 120 L430 112" fill="none" stroke="#2EC4B6" stroke-width="3" stroke-linejoin="round"/>
  <path d="M430 112 L455 70" fill="none" stroke="#FF5A5F" stroke-width="5" stroke-linecap="round"/>
  <path d="M455 70 L520 70" fill="none" stroke="#FFB020" stroke-width="4" stroke-linecap="round"/>
  <path d="M520 70 L560 20 L600 20" fill="none" stroke="#2EC4B6" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="442" cy="92" r="6" fill="#FF5A5F" stroke="#06141F" stroke-width="2"/>
</svg>`;

const other = lang === 'en' ? { href: '../', label: 'PL' } : { href: 'en/', label: 'EN' };
const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${T('SafetyStop — logbook nurkowy dla komputerów Aqualung', 'SafetyStop — dive logbook for Aqualung computers')}</title>
<meta name="description" content="${T(`Zgrywanie nurkowań przez Bluetooth, profil z prędkością wynurzania, ${fmt(sites.sites.length)} miejsc nurkowych świata, mapa, statystyki. Open source.`, `Bluetooth dive download, profile with ascent rate, ${fmt(sites.sites.length)} dive sites worldwide, map, statistics. Open source.`)}">
<link rel="alternate" hreflang="pl" href="https://davit-futures.github.io/SafetyStop/">
<link rel="alternate" hreflang="en" href="https://davit-futures.github.io/SafetyStop/en/">
<link rel="icon" href="${base}icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root { --bg:#06141F; --surface:#0E2433; --alt:#12303F; --border:#1C3A4F; --text:#E8F4FA; --muted:#7FA3B8; --accent:#2EC4B6; --warn:#FFB020; --err:#FF5A5F; --info:#5AA9E6; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 Inter, system-ui, -apple-system, sans-serif; }
  a { color: var(--accent); text-decoration: none; } a:hover { text-decoration: underline; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
  nav { position: sticky; top: 0; z-index: 10; background: rgba(6,20,31,.85); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); }
  nav .wrap { display: flex; align-items: center; gap: 24px; height: 60px; }
  nav .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; color: var(--text); font-size: 18px; }
  nav .brand img { width: 30px; height: 30px; border-radius: 8px; }
  nav .links { margin-left: auto; display: flex; gap: 20px; font-size: 14px; }
  nav .links a { color: var(--muted); } nav .links a:hover { color: var(--text); text-decoration: none; }
  header.hero { position: relative; overflow: hidden; padding: 88px 0 56px; background: radial-gradient(1200px 500px at 70% -10%, rgba(46,196,182,.18), transparent 60%), linear-gradient(180deg, #071a28, var(--bg)); }
  .hero h1 { font-size: clamp(40px, 7vw, 72px); line-height: 1.02; margin: 0 0 18px; letter-spacing: -0.03em; font-weight: 800; }
  .hero h1 span { color: var(--accent); }
  .hero p.lead { font-size: clamp(17px, 2.2vw, 21px); color: #BFD7E4; max-width: 640px; margin: 0 0 28px; }
  .pills { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 32px; }
  .pill { border: 1px solid var(--border); background: rgba(14,36,51,.7); border-radius: 999px; padding: 6px 14px; font-size: 14px; color: #BFD7E4; }
  .pill b { color: var(--text); }
  .cta { display: flex; gap: 12px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 12px; font-weight: 700; font-size: 15px; }
  .btn.primary { background: var(--accent); color: #04211E; } .btn.secondary { border: 1px solid var(--border); color: var(--text); background: var(--surface); }
  .btn:hover { text-decoration: none; filter: brightness(1.08); }
  .profile { position: absolute; right: -20px; bottom: 10px; width: 44%; height: 220px; opacity: .5; pointer-events: none; }
  .hero .wrap { position: relative; z-index: 1; }
  section { padding: 72px 0; border-top: 1px solid rgba(28,58,79,.6); }
  h2 { font-size: clamp(28px, 4vw, 40px); letter-spacing: -0.02em; margin: 0 0 12px; }
  .sub { color: var(--muted); max-width: 680px; margin: 0 0 36px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
  .feature h3 { margin: 12px 0 6px; font-size: 17px; } .feature p { margin: 0; color: var(--muted); font-size: 15px; }
  .ficon { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: rgba(46,196,182,.12); color: var(--accent); }
  .ficon svg { width: 24px; height: 24px; }
  .arch { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; align-items: stretch; }
  .arch .card h4 { margin: 0 0 6px; font-size: 15px; color: var(--accent); } .arch .card p { margin: 0; font-size: 14px; color: var(--muted); }
  .flow { text-align: center; color: var(--muted); font-size: 13px; margin: 14px 0 0; }
  table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; font-size: 15px; }
  th, td { text-align: left; padding: 12px 16px; border-bottom: 1px solid var(--border); } th { color: var(--muted); font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: .05em; }
  tr:last-child td { border-bottom: 0; }
  .timeline { position: relative; padding-left: 28px; } .timeline::before { content: ''; position: absolute; left: 8px; top: 8px; bottom: 8px; width: 2px; background: var(--border); }
  .release { position: relative; margin-bottom: 18px; } .release .dot { position: absolute; left: -26px; top: 26px; width: 14px; height: 14px; border-radius: 50%; background: var(--accent); border: 3px solid var(--bg); }
  .rhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .rhead h3 { margin: 0; font-size: 24px; color: var(--accent); }
  .rdate { margin-left: auto; color: var(--muted); font-size: 14px; } .rtitle { font-weight: 700; margin: 8px 0 6px; font-size: 17px; }
  .rfeat { margin: 0; padding-left: 20px; color: #CFE3EE; } .rfeat li { margin: 3px 0; }
  .tag { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid; margin-left: 4px; text-transform: uppercase; letter-spacing: .04em; vertical-align: middle; }
  .tag.build { color: var(--info); border-color: var(--info); } .tag.update { color: var(--accent); border-color: var(--accent); } .tag.sites { color: var(--warn); border-color: var(--warn); }
  .tag.current { color: #04211E; background: var(--warn); border-color: var(--warn); } .tag.bot { color: var(--muted); border-color: var(--border); }
  details { margin-top: 12px; } summary { cursor: pointer; color: var(--muted); font-size: 14px; }
  .commits { list-style: none; padding: 0; margin: 10px 0 0; font-size: 14px; } .commits li { padding: 6px 0; border-top: 1px solid var(--border); }
  .commits code { color: var(--accent); font-size: 13px; } .when { color: var(--muted); font-size: 12px; margin: 0 6px; }
  pre { background: #041019; border: 1px solid var(--border); border-radius: 12px; padding: 16px; overflow-x: auto; font-size: 14px; color: #CFE3EE; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  .note { color: var(--muted); font-size: 14px; }
  .vendors { columns: 3 300px; column-gap: 12px; } .vendor { break-inside: avoid; margin-bottom: 12px; }
  .vendor h4 { margin: 0 0 10px; font-size: 16px; }
  .models { display: flex; flex-wrap: wrap; gap: 6px; }
  .legend { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
  .model { font-size: 13px; padding: 3px 9px; border-radius: 8px; border: 1px solid; color: #CFE3EE; }
  .model.ok { border-color: var(--accent); background: rgba(46,196,182,.15); } .model.exp { border-color: var(--info); }
  .model.wip { border-color: rgba(255,176,32,.6); } .model.no { border-color: rgba(255,90,95,.6); color: var(--muted); }
  .steps { padding-left: 18px; margin: 14px 0 0; } .steps li { margin: 4px 0; }
  #pobierz .btn { margin-top: 6px; }
  footer { padding: 40px 0 60px; color: var(--muted); font-size: 13px; border-top: 1px solid var(--border); }
  footer p { margin: 4px 0; }
  .lang { display: inline-flex; border: 1px solid var(--border); border-radius: 999px; overflow: hidden; font-size: 13px; font-weight: 700; }
  .lang a, .lang span { padding: 4px 10px; color: var(--muted); } .lang span { background: var(--accent); color: #04211E; }
  .lang a:hover { color: var(--text); text-decoration: none; }
  nav .right { margin-left: auto; display: flex; align-items: center; gap: 20px; }
  nav .right .links { margin-left: 0; }
  @media (max-width: 900px) { .profile { width: 100%; right: 0; opacity: .18; } }
  @media (max-width: 640px) { nav .links { display: none; } .rdate { margin-left: 0; width: 100%; } }
</style>
${lang === 'pl' ? `<script>try{var l=localStorage.getItem('lang');if(l==='en'||(!l&&!/^pl/i.test(navigator.language||'')))location.replace('en/'+location.hash)}catch(e){}</script>` : ''}
</head>
<body>
<nav><div class="wrap">
  <a class="brand" href="#"><img src="${base}icon.png" alt="">SafetyStop</a>
  <div class="right">
    <div class="links"><a href="#funkcje">${T('Funkcje', 'Features')}</a><a href="#jak">${T('Jak działa', 'How it works')}</a><a href="#komputery">${T('Komputery', 'Computers')}</a><a href="#pobierz">${T('Pobierz', 'Download')}</a><a href="#wersje">${T('Wersje', 'Versions')}</a><a href="${REPO}">GitHub</a></div>
    <div class="lang" aria-label="Language">${lang === 'pl' ? '<span>PL</span>' : `<a href="${other.href}" onclick="try{localStorage.setItem('lang','pl')}catch(e){}">PL</a>`}${lang === 'en' ? '<span>EN</span>' : `<a href="${other.href}" onclick="try{localStorage.setItem('lang','en')}catch(e){}">EN</a>`}</div>
  </div>
</div></nav>

<header class="hero"><div class="wrap">
  <h1>${T('Logbook nurkowy,<br>który <span>rozumie Twój Aqualung</span>.', 'A dive logbook<br>that <span>understands your Aqualung</span>.')}</h1>
  <p class="lead">${T(`Zgrywa nurkowania z zegarka przez Bluetooth, pokazuje, gdzie wynurzałeś się za szybko, i sam podpowiada miejsce nurkowe spośród ${fmt(sites.sites.length)} miejsc na świecie. Kopia trafia na Twój Dysk Google. Bez ręcznego wpisywania „Manta Point” po raz dziesiąty.`, `Downloads dives from your watch over Bluetooth, shows where you ascended too fast and suggests the dive site from ${fmt(sites.sites.length)} sites worldwide. Backups go to your own Google Drive. No more typing "Manta Point" for the tenth time.`)}</p>
  <div class="pills">
    <span class="pill">${T('Wersja', 'Version')} <b>${esc(changelog.current)}</b></span>
    <span class="pill"><b>${computers.count}</b> ${T('komputerów nurkowych', 'dive computers')}</span>
    <span class="pill"><b>${fmt(sites.sites.length)}</b> ${T('miejsc offline', 'sites offline')}</span>
    <span class="pill">${T('Kopia na Dysku Google', 'Google Drive backup')}</span>
    <span class="pill">${T('Polski · English', 'English · Polski')}</span>
    <span class="pill">${T('Android · iOS w drodze', 'Android · iOS coming')}</span>
    <span class="pill">Open source</span>
  </div>
  <div class="cta"><a class="btn primary" href="${APK}">⬇ ${T('Pobierz na Androida', 'Download for Android')}</a><a class="btn secondary" href="#wersje">${T('Co nowego w', 'What\'s new in')} ${esc(changelog.current)}</a><a class="btn secondary" href="${REPO}">${T('Kod na GitHubie', 'Code on GitHub')}</a></div>
</div>${heroProfile}</header>

<section id="funkcje"><div class="wrap">
  <h2>${T('Funkcje', 'Features')}</h2>
  <p class="sub">${T('Wszystko, czego brakowało w DiverLog+, w jednej aplikacji, która działa też na łodzi bez internetu.', 'Everything DiverLog+ was missing, in one app that also works on the boat without internet.')}</p>
  <div class="grid">${featureCards}</div>
</div></section>

<section id="jak"><div class="wrap">
  <h2>${T('Jak to działa', 'How it works')}</h2>
  <p class="sub">${T('Aplikacja prowadzi połączenie Bluetooth, a protokół komputera nurkowego obsługuje sprawdzona biblioteka libdivecomputer (ta sama, której używa Subsurface).', 'The app runs the Bluetooth connection and the proven libdivecomputer library (the same one Subsurface uses) speaks the dive computer protocol.')}</p>
  <div class="arch">
    <div class="card"><h4>${T('Zegarek', 'Watch')}</h4><p>${T('Aqualung i330R / i770R ogłasza się po Bluetooth LE jako GD… / FQ…', 'Aqualung i330R / i770R advertise over Bluetooth LE as GD… / FQ…')}</p></div>
    <div class="card"><h4>Bluetooth (TypeScript)</h4><p>${T('react-native-ble-plx: skan, połączenie, MTU 517, zapis i powiadomienia GATT.', 'react-native-ble-plx: scan, connect, MTU 517, GATT writes and notifications.')}</p></div>
    <div class="card"><h4>${T('Rdzeń (C)', 'Core (C)')}</h4><p>${T('libdivecomputer + warstwa SafetyStop: kolejka pakietów, PIN i kod dostępu, eksport nurkowań do JSON, log odporny na crash.', 'libdivecomputer + the SafetyStop layer: packet queue, PIN and access code, dive export to JSON, crash-proof log.')}</p></div>
    <div class="card"><h4>${T('Moduł Expo', 'Expo module')}</h4><p>${T('Kotlin + JNI na Androidzie, Swift na iOS. Pobieranie na osobnym wątku.', 'Kotlin + JNI on Android, Swift on iOS. Downloads on a separate thread.')}</p></div>
    <div class="card"><h4>${T('Aplikacja', 'App')}</h4><p>${T('Expo Router, SQLite, wykresy SVG, mapa Leaflet (OSM + satelita), kopia na Dysku Google, aktualizacje EAS Update.', 'Expo Router, SQLite, SVG charts, Leaflet map (OSM + satellite), Google Drive backup, EAS Update.')}</p></div>
  </div>
  <p class="flow">${T('zegarek ⇄ Bluetooth ⇄ libdivecomputer ⇄ moduł natywny ⇄ logbook w telefonie ⇄ Twój Dysk Google', 'watch ⇄ Bluetooth ⇄ libdivecomputer ⇄ native module ⇄ logbook on the phone ⇄ your Google Drive')}</p>
  <div class="two" style="margin-top:28px">
    <div class="card"><h4 style="margin-top:0">${T('Dane miejsc nurkowych', 'Dive site data')}</h4><p class="note">${T(`Miejsca oznaczone jako nurkowe w OpenStreetMap, nazwane rafy i wraki z OpenStreetMap i GeoNames jako kandydaci, ręcznie sprawdzone miejsca z aliasami nazw. Kraje z Natural Earth. Baza budowana automatycznie przez GitHub Actions (stan: ${esc(sites.generated)}).`, `Sites tagged for diving in OpenStreetMap, named reefs and wrecks from OpenStreetMap and GeoNames as candidates, hand-checked sites with name aliases. Countries from Natural Earth. Built automatically by GitHub Actions (as of ${esc(sites.generated)}).`)}</p></div>
    <div class="card"><h4 style="margin-top:0">${T('Twoje dane', 'Your data')}</h4><p class="note">${T('Logbook jest w telefonie. Kopia idzie na Twój własny Dysk Google (aplikacja widzi tylko swoje pliki). Do grupy trafiają tylko miejsca, które sam zaznaczysz; nurkowania zostają prywatne.', 'The logbook lives on your phone. Backups go to your own Google Drive (the app only sees its own files). A group only gets the sites you check yourself; your dives stay private.')}</p></div>
    <div class="card"><h4 style="margin-top:0">${T('Aktualizacje', 'Updates')}</h4><p class="note">${T(`Wersja <b>${esc(changelog.current)}</b> = APK ${esc(latestBuild?.version ?? '')} + aktualizacje w tle. Nowy APK jest potrzebny tylko przy zmianach w kodzie natywnym; wersja wykonawcza liczona z fingerprintu pilnuje zgodności.`, `Version <b>${esc(changelog.current)}</b> = APK ${esc(latestBuild?.version ?? '')} + background updates. A new APK is only needed for native code changes; a fingerprint-based runtime version keeps them compatible.`)}</p></div>
  </div>
</div></section>

<section id="komputery"><div class="wrap">
  <h2>${T('Wspierane komputery', 'Supported computers')}</h2>
  <p class="sub">${T(`${computers.count} komputerów nurkowych z Bluetooth od ${computers.vendors.length} producentów. Protokoły pochodzą z libdivecomputer, tej samej biblioteki, której używa Subsurface. Aqualung i330R jest sprawdzony na prawdziwym sprzęcie (53 nurkowania za pierwszym razem); pozostałe czekają na pierwszy test.`, `${computers.count} Bluetooth dive computers from ${computers.vendors.length} brands. The protocols come from libdivecomputer, the same library Subsurface uses. The Aqualung i330R is tested on real hardware (53 dives on the first try); the others are waiting for their first test.`)}</p>
  <div class="legend"><span class="model ok">${T('działa', 'works')} · ${statusCount('tested')}</span><span class="model exp">${T('powinien działać (ten sam protokół)', 'should work (same protocol)')} · ${statusCount('expected')}</span><span class="model wip">${T('eksperymentalnie', 'experimental')} · ${statusCount('experimental')}</span><span class="model no">${T('jeszcze nie (OSTC)', 'not yet (OSTC)')} · ${statusCount('unsupported')}</span></div>
  <div class="vendors">${computersHtml}</div>
  <p class="note" style="margin-top:16px">${T(`Masz komputer „eksperymentalny”? Spróbuj zgrać nurkowania, a jeśli się nie uda, włącz szczegółowy log w Diagnostyce i <a href="${REPO}/issues">wyślij go w zgłoszeniu</a>.`, `Have an "experimental" computer? Try downloading dives; if it fails, turn on the detailed log in Diagnostics and <a href="${REPO}/issues">send it in an issue</a>.`)}</p>
</div></section>

<section id="pobierz"><div class="wrap">
  <h2>${T('Pobierz', 'Download')}</h2>
  <div class="two">
    <div class="card">
      <h4 style="margin-top:0">Android</h4>
      <p class="note">${T(`Najnowszy APK: wersja ${esc(latestBuild?.version ?? '')} (build ${latestBuild?.build ?? '?'}) + aktualizacje w tle do ${esc(changelog.current)}. Telefony arm64 (praktycznie wszystkie z ostatnich lat).`, `Latest APK: version ${esc(latestBuild?.version ?? '')} (build ${latestBuild?.build ?? '?'}) + background updates to ${esc(changelog.current)}. arm64 phones (practically every phone from recent years).`)}</p>
      <a class="btn primary" href="${APK}">${T('Pobierz SafetyStop.apk', 'Download SafetyStop.apk')}</a>
      <ol class="note steps">${T('<li>Otwórz ten link na telefonie i pobierz plik.</li><li>Otwórz pobrany plik i zezwól przeglądarce na instalację aplikacji z nieznanych źródeł.</li><li>Po uruchomieniu aplikacja sama pobierze najnowszą aktualizację.</li><li>W Więcej → Konto i chmura zaloguj się przez Google, żeby mieć kopię na Dysku.</li>', '<li>Open this link on your phone and download the file.</li><li>Open the downloaded file and allow the browser to install apps from unknown sources.</li><li>When started, the app downloads the latest update by itself.</li><li>In More → Account and cloud, sign in with Google to get backups on Drive.</li>')}</ol>
    </div>
    <div class="card">
      <h4 style="margin-top:0">iOS</h4>
      <p class="note">${T('Kod działa też na iPhonie, ale instalacja wymaga konta Apple Developer (TestFlight). Na razie tylko Android.', 'The code also runs on iPhone, but installing needs an Apple Developer account (TestFlight). Android only for now.')}</p>
      <h4>${T('Wszystkie wersje', 'All versions')}</h4>
      <p class="note">${T(`Poprzednie APK są w <a href="${REPO}/releases">wydaniach na GitHubie</a>.`, `Older APKs are in the <a href="${REPO}/releases">GitHub releases</a>.`)}</p>
    </div>
  </div>
</div></section>

<section id="wersje"><div class="wrap">
  <h2>${T('Historia wersji', 'Version history')}</h2>
  <p class="sub">${T('Każda wersja z listą funkcji i commitami. „Nowy APK” wymaga instalacji, „aktualizacja w tle” przychodzi sama po uruchomieniu aplikacji. Pierwsze buildy miały domyślny numer 1.0.0 z szablonu, dlatego 0.2.0 jest późniejsza.', 'Every version with its features and commits. A "new APK" needs installing; a "background update" arrives by itself when the app starts. Older entries are in Polish. The first builds had the template\'s default number 1.0.0, which is why 0.2.0 came later.')}</p>
  <div class="timeline">${releaseHtml}</div>
</div></section>

<section id="dev"><div class="wrap">
  <h2>${T('Dla deweloperów', 'For developers')}</h2>
  <div class="two">
    <div><pre>git clone --recursive ${REPO}.git
cd SafetyStop && npm install
npm run test:native     # ${T('testy rdzenia C', 'C core tests')}
npx expo run:android    # development build</pre></div>
    <div class="card"><p class="note" style="margin-top:0">${T('Commit na <code>main</code> z tagiem w opisie uruchamia GitHub Actions:', 'A commit on <code>main</code> with a tag in its message runs GitHub Actions:')}</p>
      <p class="note"><span class="tag build">[build]</span> ${T('nowy APK w Expo (EAS Build)', 'new APK in Expo (EAS Build)')}<br><span class="tag update">[update]</span> ${T('aktualizacja w tle (EAS Update)', 'background update (EAS Update)')}<br><span class="tag sites">[sites]</span> ${T('przebudowa bazy miejsc nurkowych', 'rebuild the dive site database')}<br><span class="tag">[i18n]</span> ${T('teksty aplikacji: <code>node scripts/i18n_check.mjs</code> pokazuje brakujące tłumaczenia', 'app texts: <code>node scripts/i18n_check.mjs</code> lists missing translations')}</p></div>
  </div>
</div></section>

<footer><div class="wrap">
  <p><b>SafetyStop</b> · ${T('logbook nurkowy', 'dive logbook')} · by <a href="https://davit.com.pl">DavIT Futures</a> · <a href="${REPO}">${REPO.replace('https://', '')}</a></p>
  <p>${T('Komunikacja z komputerami: libdivecomputer (LGPL-2.1). Miejsca: © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Natural Earth. Mapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri.', 'Computer communication: libdivecomputer (LGPL-2.1). Sites: © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Natural Earth. Map: Leaflet, tiles © OpenStreetMap contributors, satellite imagery © Esri.')}</p>
  <p>${T(`Czas „nie leć przed” to minimalne przerwy wg DAN; zawsze ważniejszy jest czas no-fly z komputera nurkowego. Strona wygenerowana ${new Date().toISOString().slice(0, 10)}.`, `"Don't fly before" uses the DAN minimum intervals; the no-fly time on your dive computer always comes first. Page generated ${new Date().toISOString().slice(0, 10)}.`)}</p>
</div></footer>
</body>
</html>
`;
return html;
}

/** Invite landing page: /join/?c=CODE opens the app (or offers the APK). */
function joinPage() {
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SafetyStop — zaproszenie do grupy</title>
<meta name="robots" content="noindex">
<link rel="icon" href="../icon.png">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: radial-gradient(900px 400px at 50% -10%, rgba(46,196,182,.2), transparent 60%), #06141F; color: #E8F4FA; font: 16px/1.5 system-ui, -apple-system, sans-serif; }
  main { max-width: 420px; padding: 32px 24px; text-align: center; }
  img { width: 72px; height: 72px; border-radius: 18px; }
  h1 { font-size: 26px; margin: 16px 0 6px; }
  p { color: #9FC0D2; margin: 8px 0; }
  .code { font-size: 34px; font-weight: 800; letter-spacing: 6px; color: #2EC4B6; margin: 18px 0; font-variant-numeric: tabular-nums; }
  a.btn { display: block; margin: 12px 0; padding: 14px 18px; border-radius: 14px; font-weight: 700; text-decoration: none; }
  .primary { background: #2EC4B6; color: #04211E; } .secondary { border: 1px solid #1C3A4F; color: #E8F4FA; background: #0E2433; }
  small { color: #7FA3B8; display: block; margin-top: 18px; }
</style>
</head>
<body>
<main>
  <img src="../icon.png" alt="">
  <h1 id="t">Zaproszenie do grupy</h1>
  <p id="s">Wspólna baza miejsc nurkowych w SafetyStop.</p>
  <div class="code" id="code">—</div>
  <a class="btn primary" id="open" href="#">Otwórz w SafetyStop</a>
  <a class="btn secondary" id="apk" href="${APK}">Nie masz aplikacji? Pobierz APK</a>
  <small id="h">Albo w aplikacji: Więcej → Grupy znajomych → Dołącz kodem.</small>
</main>
<script>
  var code = (new URLSearchParams(location.search).get('c') || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  document.getElementById('code').textContent = code || '—';
  var en = !/^pl/i.test(navigator.language || '');
  if (en) {
    document.documentElement.lang = 'en';
    document.title = 'SafetyStop — group invite';
    document.getElementById('t').textContent = 'Group invite';
    document.getElementById('s').textContent = 'A shared dive site database in SafetyStop.';
    document.getElementById('open').textContent = 'Open in SafetyStop';
    document.getElementById('apk').textContent = "Don't have the app? Download the APK";
    document.getElementById('h').textContent = 'Or in the app: More → Friends\u2019 groups → Join with a code.';
  }
  var fallback = encodeURIComponent(location.href.split('?')[0].replace(/join[/]?$/, '') + (en ? 'en/' : '') + '#pobierz');
  var android = /android/i.test(navigator.userAgent);
  document.getElementById('open').href = android
    ? 'intent://join?code=' + code + '#Intent;scheme=safetystop;package=com.davitfutures.safetystop;S.browser_fallback_url=' + fallback + ';end'
    : 'safetystop://join?code=' + code;
</script>
</body>
</html>
`;
}

mkdirSync(join(OUT, 'en'), { recursive: true });
mkdirSync(join(OUT, 'join'), { recursive: true });
writeFileSync(join(OUT, 'join', 'index.html'), joinPage());
const pl = page('pl');
const en = page('en');
writeFileSync(join(OUT, 'index.html'), pl);
writeFileSync(join(OUT, 'en', 'index.html'), en);
writeFileSync(join(OUT, '.nojekyll'), '');
copyFileSync('assets/icon.png', join(OUT, 'icon.png'));
console.log(`site: ${join(OUT, 'index.html')} + en/ (${Math.round(pl.length / 1024)} KB, ${commits.length} commits, ${releases.length} releases)`);
