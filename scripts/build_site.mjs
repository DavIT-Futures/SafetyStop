#!/usr/bin/env node
/**
 * Builds the project website (GitHub Pages) into site/:
 * features, how it works, and the version history from src/data/changelog.json
 * with every git commit grouped under the release that shipped it.
 *
 *   node scripts/build_site.mjs [outDir]
 */
import { execSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'site';
const REPO = 'https://github.com/DavIT-Futures/SafetyStop';
/** Custom domain (GitHub Pages reads it from the CNAME file; github.io redirects here). */
const DOMAIN = 'safetystop.davit.com.pl';
const SITE = `https://${DOMAIN}/`;

// The story illustration lives in the app (src/data/maldivesArt.ts); the site reuses the same SVG.
const MALDIVES_SVG = readFileSync('src/data/maldivesArt.ts', 'utf8').match(/`(<svg[\s\S]*?<\/svg>)`/)[1];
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
  ['import', T('Import nurkowań', 'Dive import'), T('Nurkowania z DiverLog+ pobierasz jednym stuknięciem po zalogowaniu do DiveCloud w aplikacji, razem z godziną z telefonu, GPS, miejscem i notatkami. Pliki UDDF i Subsurface uzupełniają nurkowania o miejsca.', 'Get your DiverLog+ dives with one tap after signing in to DiveCloud inside the app, with the phone time, GPS, site and notes. UDDF and Subsurface files add sites to your dives.')],
  ['dup', T('Duplikaty i dwie godziny', 'Duplicates and two clocks'), T('Wykrywa to samo nurkowanie zapisane dwa razy po profilu, nie po dacie. Zegarek i telefon mają osobne godziny, a Ty wybierasz prawdziwą.', 'Finds the same dive saved twice by its profile, not by its date. The watch and phone times are stored separately and you pick the right one.')],
  ['stats', T('Mój świat i statystyki', 'My world and statistics'), T('Mapa świata z odwiedzonymi krajami i miejscami, wykresy nurkowań w czasie, głębokości, długości i temperatury wody, rekordy i bieżący wyjazd.', 'A world map of the countries and places you dived, charts of dives over time, depth, length and water temperature, records and the current trip.')],
  ['share', T('Karta nurkowania i PDF', 'Dive card and PDF'), T('Obrazek nurkowania z profilem i przystankiem 5 m do wysłania znajomym oraz logbook w PDF z polem na podpis partnera albo pieczątkę centrum.', 'A dive picture with the profile and the 5 m stop to send to friends, and a logbook PDF with a box for your buddy\'s signature or the dive centre\'s stamp.')],
  ['plane', T('Nie leć przed…', 'Don\'t fly before…'), T('Odliczanie do bezpiecznego lotu po nurkowaniach według minimalnych przerw DAN.', 'Countdown to a safe flight after diving, based on the DAN minimum intervals.')],
  ['pin', T('GPS i miejsce do każdego nurkowania', 'GPS and site for every dive'), T('Położenie telefonu przy zgrywaniu, z osi czasu Google, ze zdjęcia, z łodzi albo z DiverLog+. Miejsca bez GPS znajdzie po nazwie.', 'Phone location during the download, from Google Timeline, from a photo, from the boat or from DiverLog+. Sites without GPS are found by name.')],
  ['globe', T(`${fmt(sites.sites.length)} miejsc do wyboru`, `${fmt(sites.sites.length)} sites to pick from`), T('Miejsce nurkowania wybierasz z wbudowanej bazy świata z OpenStreetMap, GeoNames i Wikidata: działa offline. Czego nie ma w bazie, znajdziesz w internecie (OpenStreetMap). W zakładce Miejsca przełączasz Moje / Wszystkie.', 'Pick the site of a dive from the built-in world database from OpenStreetMap, GeoNames and Wikidata that works offline. Anything missing can be searched online (OpenStreetMap). Switch between Mine and All in the Sites tab.')],
  ['map', T('Mapa i satelita', 'Map and satellite'), T('OpenStreetMap i zdjęcia satelitarne raf, klastry tysięcy miejsc, Twoje miejsca i wybór punktu jednym stuknięciem.', 'OpenStreetMap and satellite imagery of reefs, clusters of thousands of sites, your own sites and picking a point with one tap.')],
  ['people', T('Grupy ze znajomymi', 'Groups with friends'), T('Wspólna baza miejsc z ekipą, z którą nurkujesz. Zapraszasz kodem albo linkiem, sam wybierasz, co udostępniasz, a miejsca bez GPS dostają pozycję od znajomych.', 'One site database with the people you dive with. Invite with a code or link, choose what you share, and your sites without GPS get positions from friends.')],
  ['drive', T('Kopia na Dysku Google', 'Google Drive backup'), T('Logowanie kontem Google i codzienna kopia logbooka w widocznym folderze „SafetyStop” na Twoim Dysku. Nowy telefon? Zaloguj się i przywróć.', 'Sign in with Google and get a daily logbook backup in a visible "SafetyStop" folder on your Drive. New phone? Sign in and restore.')],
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

// Screenshot for each feature (assets/screens, workflow "Screenshots").
const FEATURE_SHOT = { bt: 'sync', profile: 'profile-fast', globe: 'sites-map', pin: 'import', import: 'divecloud', drive: 'cloud', dup: 'duplicates', people: 'groups', map: 'dive-map', plane: 'start', stats: 'world', share: 'dive-card', lang: 'settings', cloud: 'changelog' };
const featureShot = (k, t) => {
  const f = FEATURE_SHOT[k];
  if (!f || !existsSync(`assets/screens/${lang}/${f}.webp`)) return '';
  const src = `${base}screens/${lang}/${f}.webp`;
  return `<a class="fshot" href="${src}" target="_blank" rel="noopener"><img src="${src}" width="540" height="1200" loading="lazy" alt="${esc(t)}"></a>`;
};
const featureCards = FEATURES.map(([k, t, d], i) => `<div class="entry${i < 2 ? ' big' : ''}"><div class="no">#${String(i + 1).padStart(2, '0')}${icon(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p>${featureShot(k, t)}</div>`).join('\n');

// Real screenshots from the Android emulator (workflow "Screenshots", sample logbook).
const SHOTS = [
  ['start', T('Start', 'Start'), T('„Nie leć przed” na samej górze, mapa krajów i statystyki.', '"No fly until" at the very top, a country map and statistics.')],
  ['logbook', T('Logbook', 'Logbook'), T('Miniatury profili, flagi krajów, filtry.', 'Profile thumbnails, country flags, filters.')],
  ['dive', T('Nurkowanie', 'Dive'), T('Profil, temperatura, butla, miejsce i notatki.', 'Profile, temperature, tank, site and notes.')],
  ['profile-fast', T('Analiza profilu', 'Profile analysis'), T('Za szybkie wynurzanie zaznaczone na czerwono, zoom i odczyt.', 'Too-fast ascents marked in red, zoom and readout.')],
  ['stats', T('Statystyki', 'Statistics'), T('Głębokości, czasy, temperatury i prędkość wynurzania.', 'Depths, times, temperatures and ascent rates.')],
  ['world', T('Mój świat', 'My world'), T('Odwiedzone kraje, wyjazdy i wykresy.', 'Visited countries, trips and charts.')],
  ['dive-card', T('Karta nurkowania', 'Dive card'), T('Obrazek do wysłania znajomym.', 'An image to send to friends.')],
  ['dive-map', T('Mapa nurkowań', 'Dive map'), T('Wszystkie Twoje nurkowania na mapie OSM.', 'All your dives on an OSM map.')],
  ['sites', T('Miejsca', 'Sites'), T('Twoje miejsca i baza miejsc świata offline.', 'Your sites and the offline world database.')],
].filter(([k]) => existsSync(`assets/screens/${lang}/${k}.webp`));
const shotsHtml = SHOTS.map(([k, t, d]) => `<figure class="shot"><div class="phone"><img src="${base}screens/${lang}/${k}.webp" width="540" height="1200" loading="lazy" alt="${esc(t)}"></div><figcaption><b>${esc(t)}</b>${esc(d)}</figcaption></figure>`).join('');

const releaseItems = releases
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
;
const SHOWN = 6;
const releaseHtml = releaseItems.slice(0, SHOWN).join('\n') + (releaseItems.length > SHOWN ? `<details class="older"><summary>${T(`Starsze wersje (${releaseItems.length - SHOWN})`, `Older versions (${releaseItems.length - SHOWN})`)}</summary>${releaseItems.slice(SHOWN).join('\n')}</details>` : '');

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

// ---- Dive visuals (built at generation time, no libraries) -------------------
// Section depths: the page is one dive. Descend through the features, reach the
// bottom at the computers, then ascend through the versions to the 5 m safety stop
// (download) and surface in the footer.
const DEPTH = { top: 0, funkcje: 6, ekrany: 9, jak: 12, komputery: 18, wersje: 15, historia: 12, dev: 9, pobierz: 5, foot: 0 };
const WATER = [
  [0, [31, 132, 160]],
  [5, [21, 104, 134]],
  [10, [12, 72, 100]],
  [15, [7, 46, 70]],
  [18, [4, 30, 48]],
];
const water = (d) => {
  for (let i = 1; i < WATER.length; i++) {
    const [d0, c0] = WATER[i - 1];
    const [d1, c1] = WATER[i];
    if (d <= d1) {
      const t = Math.max(0, (d - d0) / (d1 - d0));
      return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(',')})`;
    }
  }
  return `rgb(${WATER[WATER.length - 1][1].join(',')})`;
};
const sectionBg = (from, to) => `background:linear-gradient(180deg,${water(from)},${water(to)})`;

// Nautical-chart contour rings around a "reef" (deterministic, so builds are stable).
const contours = (() => {
  const rings = [];
  const labels = [];
  for (let i = 0; i < 9; i++) {
    const R = 46 + i * 34;
    const pts = [];
    for (let k = 0; k <= 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      const r = R * (1 + 0.13 * Math.sin(3 * a + i * 0.7) + 0.07 * Math.sin(5 * a + 1.3 + i * 0.4) + 0.04 * Math.sin(9 * a + i));
      pts.push(`${(300 + r * Math.cos(a) * 1.25).toFixed(1)},${(300 + r * Math.sin(a)).toFixed(1)}`);
    }
    rings.push(`<path d="M${pts.join('L')}Z"/>`);
    if (i % 2 === 1) {
      const a = -0.6;
      const r = R * (1 + 0.13 * Math.sin(3 * a + i * 0.7) + 0.07 * Math.sin(5 * a + 1.3 + i * 0.4) + 0.04 * Math.sin(9 * a + i));
      labels.push(`<text x="${(300 + r * Math.cos(a) * 1.25).toFixed(0)}" y="${(300 + r * Math.sin(a)).toFixed(0)}">${(i + 1) * 5}</text>`);
    }
  }
  return `<svg class="chart" viewBox="0 0 600 600" aria-hidden="true"><g fill="none">${rings.join('')}</g><g class="soundings">${labels.join('')}<text x="120" y="80">32</text><text x="510" y="140">27</text><text x="80" y="470">41</text><text x="470" y="540">38</text><text x="300" y="306">3</text></g></svg>`;
})();

// A realistic-looking dive profile: minutes → depth, with a too-fast ascent and the stop.
const PROFILE = [
  [0, 0], [1.5, 0.4], [3, 7], [4.5, 14.2], [6, 17.6], [8, 18.4], [10, 17.1], [12, 17.9], [14, 16.2], [17, 16.8], [20, 15.1],
  [23, 15.9], [26, 13.4], [29, 12.8], [32, 11.2], [35, 10.6], [37, 10.1], [38, 9.8], [39.2, 6.4], [40, 5.4], [40.5, 5.1],
  [43.5, 5], [44, 4.4], [46, 1.4], [47, 0],
];
const profileSvg = (() => {
  const W = 1200;
  const H = 260;
  const X = (m) => 70 + (m / 50) * (W - 110);
  const Y = (d) => 30 + (d / 20) * (H - 60);
  const seg = (a, b) => PROFILE.filter(([m]) => m >= a && m <= b).map(([m, d]) => `${X(m).toFixed(1)},${Y(d).toFixed(1)}`).join(' ');
  const all = PROFILE.map(([m, d]) => `${X(m).toFixed(1)},${Y(d).toFixed(1)}`).join(' ');
  const grid = [0, 5, 10, 15, 20].map((d) => `<line x1="70" x2="${W - 40}" y1="${Y(d)}" y2="${Y(d)}"/><text x="58" y="${Y(d) + 4}" text-anchor="end">${d} m</text>`).join('');
  return `<svg class="dive" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T('Przykładowy profil nurkowania: 18,4 m, 47 minut, przystanek bezpieczeństwa na 5 m', 'Sample dive profile: 18.4 m, 47 minutes, safety stop at 5 m')}">
  <defs><linearGradient id="pf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9FF3E8" stop-opacity=".28"/><stop offset="1" stop-color="#9FF3E8" stop-opacity="0"/></linearGradient></defs>
  <g class="grid">${grid}</g>
  <rect class="zone" x="70" y="${Y(3)}" width="${W - 110}" height="${Y(6) - Y(3)}"/>
  <text class="zlabel" x="76" y="${Y(6) + 14}">${T('strefa przystanku 3–6 m', 'safety stop zone 3–6 m')}</text>
  <polygon class="area" points="${X(0)},${Y(0)} ${all} ${X(47)},${Y(0)}"/>
  <polyline class="line" pathLength="1" points="${all} ${X(50)},${Y(0)}"/>
  <polyline class="fast" points="${seg(38, 39.2)}"/>
  <polyline class="stop" points="${seg(40.5, 43.5)}"/>
  <g class="marks">
    <circle cx="${X(8)}" cy="${Y(18.4)}" r="5"/><text x="${X(8)}" y="${Y(18.4) + 22}" text-anchor="middle">max 18,4 m</text>
    <circle class="m-fast" cx="${X(38.6)}" cy="${Y(8.1)}" r="5"/><text class="t-fast" x="${X(38.6) - 12}" y="${Y(8.1) + 4}" text-anchor="end">${T('za szybko · 12 m/min', 'too fast · 12 m/min')}</text>
    <text class="t-stop" x="${X(42)}" y="${Y(5) - 14}" text-anchor="middle">5 m · 3:00</text>
  </g>
  <g class="axis"><text x="${X(0)}" y="${H - 4}">0:00</text><text x="${X(15)}" y="${H - 4}">15:00</text><text x="${X(30)}" y="${H - 4}">30:00</text><text x="${X(45)}" y="${H - 4}">45:00</text></g>
</svg>`;
})();

// Rising bubbles (pure CSS animation, disabled for prefers-reduced-motion).
const bubbles = (n, seed) =>
  Array.from({ length: n }, (_, i) => {
    const r = (k) => ((Math.sin((i + 1) * 12.9898 * k + seed) * 43758.5453) % 1 + 1) % 1;
    return `<i style="left:${(r(1) * 100).toFixed(1)}%;--s:${(4 + r(2) * 10).toFixed(0)}px;--t:${(7 + r(3) * 9).toFixed(1)}s;--dl:-${(r(4) * 14).toFixed(1)}s;--dx:${(r(5) * 30 - 15).toFixed(0)}px"></i>`;
  }).join('');

const depthLabel = (key, label) => `<div class="depth"><span class="dm">${String(DEPTH[key]).padStart(2, '0')} m</span><span class="dl">${label}</span></div>`;

const other = lang === 'en' ? { href: '../', label: 'PL' } : { href: 'en/', label: 'EN' };
const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${T('SafetyStop — logbook nurkowy dla komputerów Aqualung', 'SafetyStop — dive logbook for Aqualung computers')}</title>
<meta name="description" content="${T(`Logbook nurkowań: zgrywanie przez Bluetooth, import z DiverLog+, profil z prędkością wynurzania, statystyki, miejsce i GPS do każdego nurkowania (${fmt(sites.sites.length)} miejsc świata). Open source.`, `Dive logbook: Bluetooth download, DiverLog+ import, profile with ascent rate, statistics, site and GPS for every dive (${fmt(sites.sites.length)} sites worldwide). Open source.`)}">
<meta name="theme-color" content="${water(0)}">
<link rel="canonical" href="${SITE}${lang === 'en' ? 'en/' : ''}">
<link rel="alternate" hreflang="pl" href="${SITE}">
<link rel="alternate" hreflang="en" href="${SITE}en/">
<link rel="icon" href="${base}icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800&family=JetBrains+Mono:wght@400;600;800&family=Instrument+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root { --text:#F2FBFF; --soft:rgba(226,244,252,.78); --muted:rgba(206,232,244,.6); --line:rgba(255,255,255,.14); --glass:rgba(2,20,32,.28); --stop:#FFB020; --fast:#FF6B5E; --foam:#9FF3E8; --abyss:#02131F;
    --display:'Bricolage Grotesque', Georgia, serif; --mono:'JetBrains Mono', ui-monospace, monospace; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; background: var(--abyss); }
  body { margin: 0; color: var(--text); font: 16px/1.6 'Instrument Sans', system-ui, -apple-system, sans-serif; background: ${water(0)}; overflow-x: hidden; }
  a { color: var(--foam); text-decoration: underline; text-decoration-color: rgba(159,243,232,.4); text-underline-offset: 3px; }
  a:hover { text-decoration-color: var(--foam); }
  code { font-family: var(--mono); font-size: .88em; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 0 28px; position: relative; z-index: 1; }

  /* nav */
  nav { position: fixed; inset: 0 0 auto; z-index: 20; transition: background .3s; }
  nav.solid { background: rgba(2,24,38,.82); backdrop-filter: blur(12px); box-shadow: 0 1px 0 var(--line); }
  nav .wrap { display: flex; align-items: center; gap: 24px; height: 64px; }
  nav .brand { display: flex; align-items: center; gap: 10px; font: 800 19px var(--display); color: var(--text); text-decoration: none; letter-spacing: -.01em; }
  nav .brand img { width: 30px; height: 30px; border-radius: 8px; }
  nav .right { margin-left: auto; display: flex; align-items: center; gap: 22px; }
  nav .links { display: flex; gap: 20px; font-size: 14px; }
  nav .links a { color: var(--soft); text-decoration: none; } nav .links a:hover { color: #fff; }
  .lang { display: inline-flex; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; font: 600 12px var(--mono); }
  .lang a, .lang span { padding: 5px 10px; color: var(--soft); text-decoration: none; } .lang span { background: var(--text); color: #04324A; }

  /* surface + hero */
  header.hero { position: relative; overflow: hidden; padding: 128px 0 40px; background: linear-gradient(180deg, #5BC0D8 0, ${water(0)} 210px, ${water(4)} 100%); }
  .rays { position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(105deg, transparent 0 70px, rgba(255,255,255,.07) 70px 110px, transparent 110px 190px); -webkit-mask: linear-gradient(180deg, #000, transparent 75%); mask: linear-gradient(180deg, #000, transparent 75%); animation: sway 14s ease-in-out infinite alternate; }
  @keyframes sway { to { transform: translateX(-60px) skewX(-3deg); } }
  .waterline { position: absolute; left: 0; right: 0; top: 0; height: 34px; width: 200%; }
  .waterline path { fill: rgba(255,255,255,.22); }
  .waterline { animation: drift 18s linear infinite; } @keyframes drift { to { transform: translateX(-50%); } }
  .chart { position: absolute; right: -180px; top: 40px; width: 860px; pointer-events: none; }
  .chart path { stroke: rgba(255,255,255,.13); stroke-width: 1.1; }
  .chart path:nth-child(odd) { stroke-dasharray: 2 5; }
  .soundings text { font: 11px var(--mono); fill: rgba(255,255,255,.35); }
  .hero-grid { display: grid; grid-template-columns: 1.35fr .9fr; gap: 48px; align-items: center; }
  .kicker { font: 600 13px var(--mono); letter-spacing: .14em; text-transform: uppercase; color: var(--foam); margin: 0 0 18px; display: flex; gap: 10px; align-items: center; }
  .kicker::before { content: ''; width: 28px; height: 2px; background: var(--stop); }
  .hero h1 { font: 800 clamp(44px, 7.4vw, 88px)/.95 var(--display); letter-spacing: -.035em; margin: 0 0 22px; text-wrap: balance; }
  .hero h1 em { font-style: normal; color: var(--stop); position: relative; white-space: nowrap; }
  .hero h1 em::after { content: ''; position: absolute; left: 0; right: 0; bottom: .04em; height: .09em; background: var(--stop); opacity: .35; border-radius: 2px; }
  .lead { font-size: clamp(17px, 2vw, 20px); color: var(--soft); max-width: 600px; margin: 0 0 30px; }
  .cta { display: flex; gap: 12px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; gap: 10px; padding: 14px 22px; border-radius: 14px; font-weight: 600; font-size: 15px; text-decoration: none; transition: transform .15s, background .15s; }
  .btn:hover { transform: translateY(-2px); }
  .btn.primary { background: var(--stop); color: #2B1A00; box-shadow: 0 10px 30px -10px rgba(255,176,32,.7); }
  .btn.ghost { color: var(--text); border: 1px solid rgba(255,255,255,.3); background: rgba(255,255,255,.06); }
  .btn svg { width: 18px; height: 18px; }
  .facts { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 34px 0 0; padding: 0; list-style: none; font: 13px var(--mono); color: var(--soft); }
  .facts b { color: var(--text); font-weight: 800; }

  /* the dive computer readout */
  .computer { position: relative; justify-self: center; width: min(340px, 100%); aspect-ratio: 1; border-radius: 50%; padding: 18px; background: conic-gradient(from 200deg, #3A4A55, #11181D 30%, #5A6C78 52%, #0D1418 75%, #3A4A55); box-shadow: 0 40px 80px -30px rgba(0,0,0,.7), inset 0 0 0 2px rgba(255,255,255,.08); }
  .computer::before { content: ''; position: absolute; inset: 6px; border-radius: 50%; background: repeating-conic-gradient(from 0deg, rgba(255,255,255,.35) 0 .6deg, transparent .6deg 6deg); -webkit-mask: radial-gradient(circle, transparent 66%, #000 67%, #000 72%, transparent 73%); mask: radial-gradient(circle, transparent 66%, #000 67%, #000 72%, transparent 73%); }
  .lcd { position: relative; height: 100%; border-radius: 50%; background: radial-gradient(circle at 35% 25%, #0D2A36, #03121A 70%); display: grid; place-content: center; text-align: center; font-family: var(--mono); box-shadow: inset 0 0 30px rgba(0,0,0,.8); overflow: hidden; }
  .lcd .lbl { font-size: 10px; letter-spacing: .2em; color: rgba(159,243,232,.6); }
  .lcd .dep { font-size: 64px; font-weight: 800; line-height: 1; color: var(--foam); text-shadow: 0 0 18px rgba(159,243,232,.45); }
  .lcd .dep small { font-size: 20px; }
  .lcd .stopbox { margin: 10px auto 0; padding: 4px 12px; border: 1.5px solid var(--stop); border-radius: 8px; color: var(--stop); font-weight: 800; font-size: 20px; text-shadow: 0 0 12px rgba(255,176,32,.5); }
  .lcd .stopbox span { font-size: 10px; letter-spacing: .18em; font-weight: 600; margin-right: 8px; }
  .lcd .row { display: flex; justify-content: center; gap: 16px; margin-top: 12px; font-size: 12px; color: rgba(226,244,252,.7); }
  .asc { position: absolute; left: 13%; top: 30%; bottom: 30%; width: 6px; display: flex; flex-direction: column; gap: 3px; }
  .asc i { flex: 1; border-radius: 2px; background: rgba(159,243,232,.15); } .asc i.on { background: var(--foam); box-shadow: 0 0 6px var(--foam); }

  .profile-wrap { margin-top: 56px; overflow-x: auto; scrollbar-width: none; }
  .dive { width: 100%; height: auto; overflow: visible; }
  .dive .grid line { stroke: rgba(255,255,255,.1); stroke-dasharray: 3 6; } .dive text { font: 12px var(--mono); fill: rgba(226,244,252,.6); }
  .dive .zone { fill: rgba(255,176,32,.1); } .dive .zlabel { fill: rgba(255,176,32,.85); font-size: 11px; letter-spacing: .06em; }
  .dive .area { fill: url(#pf); } .dive polyline { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .dive .line { stroke: var(--foam); stroke-width: 2.5; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 3.2s .3s cubic-bezier(.5,0,.2,1) forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  .dive .fast { stroke: var(--fast); stroke-width: 5; } .dive .stop { stroke: var(--stop); stroke-width: 6; }
  .dive .fast, .dive .stop, .dive .marks { opacity: 0; animation: fade .6s 3s forwards; } @keyframes fade { to { opacity: 1; } }
  .dive .marks circle { fill: var(--foam); stroke: #04324A; stroke-width: 2; } .dive .marks .m-fast { fill: var(--fast); }
  .dive .marks text { fill: var(--text); font-size: 13px; font-weight: 600; } .dive .t-fast { fill: var(--fast) !important; } .dive .t-stop { fill: var(--stop) !important; font-size: 15px !important; font-weight: 800 !important; }
  .dive .axis text { fill: rgba(226,244,252,.45); font-size: 11px; }

  /* screenshots */
  .shots { display: flex; gap: 28px; overflow-x: auto; scroll-snap-type: x mandatory; padding: 8px max(24px, calc((100vw - 1120px) / 2 + 28px)) 28px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.3) transparent; }
  .shot { flex: 0 0 auto; width: 250px; margin: 0; scroll-snap-align: center; }
  .shot .phone { border-radius: 30px; padding: 7px; background: #0b1218; box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 24px 50px rgba(0,0,0,.45); }
  .shot img { display: block; width: 100%; height: auto; border-radius: 24px; }
  .shot figcaption { margin-top: 14px; color: var(--soft); font-size: 14px; line-height: 1.45; }
  .shot figcaption b { display: block; color: var(--text); font: 600 16px var(--display); margin-bottom: 2px; }

  /* bubbles */
  .bubbles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .bubbles i { position: absolute; bottom: -20px; width: var(--s); height: var(--s); border-radius: 50%; border: 1px solid rgba(255,255,255,.5); background: radial-gradient(circle at 30% 30%, rgba(255,255,255,.55), rgba(255,255,255,.05) 60%); animation: rise var(--t) linear var(--dl) infinite; }
  @keyframes rise { 0% { transform: translate(0,0); opacity: 0; } 10% { opacity: .9; } 50% { transform: translate(var(--dx), -55vh); } 100% { transform: translate(0, -115vh); opacity: 0; } }

  /* sections = depth layers */
  section { position: relative; padding: 96px 0; }
  .depth { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; font-family: var(--mono); }
  .depth .dm { font-size: 13px; font-weight: 800; color: #04324A; background: var(--foam); padding: 3px 9px; border-radius: 6px; }
  .depth .dl { font-size: 12px; letter-spacing: .16em; text-transform: uppercase; color: var(--muted); }
  h2 { font: 800 clamp(32px, 4.6vw, 54px)/1 var(--display); letter-spacing: -.03em; margin: 0 0 16px; text-wrap: balance; }
  .sub { color: var(--soft); max-width: 680px; margin: 0 0 44px; font-size: 17px; }
  .note { color: var(--muted); font-size: 14px; }

  /* features as a logbook */
  .log { display: grid; grid-template-columns: repeat(2, 1fr); column-gap: 56px; counter-reset: dive; }
  .entry { display: grid; grid-template-columns: 54px 1fr; gap: 4px 16px; padding: 22px 0; border-top: 1px solid var(--line); }
  .entry .no { font: 600 12px var(--mono); color: var(--muted); grid-row: span 2; padding-top: 4px; }
  .entry .no svg { display: block; width: 26px; height: 26px; margin-top: 8px; color: var(--foam); }
  .entry h3 { margin: 0; font: 600 21px/1.2 var(--display); letter-spacing: -.01em; }
  .entry p { margin: 0; color: var(--soft); font-size: 15px; }
  .entry.big { grid-column: span 2; grid-template-columns: 54px 1fr 1fr; align-items: start; }
  .entry.big h3 { font-size: 28px; } .entry.big p { grid-column: 3; grid-row: 1 / span 2; font-size: 16px; }
  .entry:has(.fshot) { grid-template-columns: 54px 1fr 104px; } .entry.big:has(.fshot) { grid-template-columns: 54px 1fr 1fr 120px; }
  .fshot { grid-column: -2; grid-row: 1 / span 2; display: block; border-radius: 16px; padding: 4px; background: #0b1218; box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 14px 30px rgba(0,0,0,.35); transition: transform .2s; }
  .fshot:hover { transform: translateY(-3px) rotate(-1deg); } .fshot img { display: block; width: 100%; height: auto; border-radius: 12px; }

  /* how it works: a descent line */
  .line-chain { position: relative; display: grid; grid-template-columns: repeat(5, 1fr); gap: 18px; padding-top: 30px; }
  .line-chain::before { content: ''; position: absolute; left: 0; right: 0; top: 8px; border-top: 2px dashed rgba(255,255,255,.3); }
  .node { position: relative; }
  .node::before { content: ''; position: absolute; top: -29px; left: 0; width: 14px; height: 14px; border-radius: 50%; background: var(--stop); box-shadow: 0 0 0 4px rgba(255,176,32,.2); }
  .node .k { font: 600 11px var(--mono); color: var(--muted); letter-spacing: .1em; }
  .node h4 { margin: 4px 0 6px; font: 600 18px var(--display); }
  .node p { margin: 0; font-size: 14px; color: var(--soft); }
  .panes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 56px; }
  .pane { border-left: 2px solid var(--line); padding: 2px 0 2px 18px; }
  .pane h4 { margin: 0 0 6px; font: 600 17px var(--display); }

  /* computers */
  .legend { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 26px; }
  .vendors { columns: 3 300px; column-gap: 32px; }
  .vendor { break-inside: avoid; padding: 16px 0 18px; border-top: 1px solid var(--line); }
  .vendor h4 { margin: 0 0 10px; font: 600 17px var(--display); display: flex; justify-content: space-between; }
  .vendor h4 .note { font-family: var(--mono); }
  .models { display: flex; flex-wrap: wrap; gap: 6px; }
  .model { font: 12px var(--mono); padding: 3px 8px; border-radius: 6px; border: 1px solid; color: var(--soft); }
  .model.ok { border-color: var(--foam); color: #04324A; background: var(--foam); font-weight: 600; } .model.exp { border-color: rgba(159,243,232,.5); }
  .model.wip { border-color: rgba(255,176,32,.6); } .model.no { border-color: rgba(255,107,94,.5); color: var(--muted); }

  /* versions as a logbook rope */
  .timeline { position: relative; padding-left: 34px; }
  .timeline::before { content: ''; position: absolute; left: 9px; top: 10px; bottom: 10px; width: 3px; background: repeating-linear-gradient(180deg, rgba(255,255,255,.35) 0 8px, rgba(255,255,255,.12) 8px 12px); border-radius: 2px; }
  .release { position: relative; padding: 18px 0 22px; border-top: 1px solid var(--line); }
  .release .dot { position: absolute; left: -31px; top: 24px; width: 15px; height: 15px; border-radius: 50%; background: var(--abyss); border: 3px solid var(--foam); }
  .rhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .rhead h3 { margin: 0; font: 800 26px var(--mono); letter-spacing: -.03em; }
  .rdate { margin-left: auto; color: var(--muted); font: 13px var(--mono); }
  .rtitle { font: 600 19px/1.3 var(--display); margin: 8px 0 6px; }
  .rfeat { margin: 0; padding-left: 20px; color: var(--soft); font-size: 15px; } .rfeat li { margin: 3px 0; }
  .tag { display: inline-block; font: 600 10px var(--mono); padding: 2px 8px; margin-right: 4px; border-radius: 999px; border: 1px solid; text-transform: uppercase; letter-spacing: .06em; vertical-align: middle; }
  .tag.build { color: #9CC9FF; border-color: #9CC9FF; } .tag.update { color: var(--foam); border-color: var(--foam); } .tag.sites { color: var(--stop); border-color: var(--stop); }
  .tag.current { color: #2B1A00; background: var(--stop); border-color: var(--stop); } .tag.bot { color: var(--muted); border-color: var(--line); }
  details { margin-top: 10px; } summary { cursor: pointer; color: var(--muted); font: 13px var(--mono); }
  .older > summary { font-size: 15px; color: var(--foam); padding: 18px 0; border-top: 1px solid var(--line); list-style: none; }
  .older > summary::before { content: '+ '; } .older[open] > summary::before { content: '− '; }
  .commits { list-style: none; padding: 0; margin: 10px 0 0; font-size: 14px; } .commits li { padding: 6px 0; border-top: 1px dashed var(--line); color: var(--soft); }
  .commits code { color: var(--foam); } .when { color: var(--muted); font: 12px var(--mono); margin: 0 6px; }
  .commits a { text-decoration: none; }

  /* story */
  .story { display: grid; grid-template-columns: 1.25fr 1fr; gap: 44px; align-items: center; }
  .story .art { margin: 0; border-radius: 22px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 30px 60px -20px rgba(0,0,0,.6); }
  .story .art svg { display: block; width: 100%; height: auto; }
  .tale p { color: var(--soft); font-size: 16px; margin: 0 0 14px; } .tale b { color: var(--text); } .tale .kicker { color: var(--foam); }
  @media (max-width: 900px) { .story { grid-template-columns: 1fr; } }

  /* developers */
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 28px; }
  pre { margin: 0; background: rgba(0,10,18,.55); border: 1px solid var(--line); border-radius: 14px; padding: 20px; overflow-x: auto; font: 14px/1.7 var(--mono); color: var(--soft); }

  /* download = the safety stop */
  #pobierz { overflow: hidden; }
  .stopband { position: absolute; left: 0; right: 0; top: 50%; height: 180px; transform: translateY(-50%); background: linear-gradient(180deg, transparent, rgba(255,176,32,.09) 30%, rgba(255,176,32,.09) 70%, transparent); pointer-events: none; }
  .stopgrid { display: grid; grid-template-columns: 1.1fr 1fr; gap: 48px; align-items: start; }
  .timer { font: 800 clamp(72px, 12vw, 140px)/.9 var(--mono); color: var(--stop); letter-spacing: -.05em; text-shadow: 0 0 40px rgba(255,176,32,.35); margin: 6px 0 10px; }
  .steps { padding: 0; margin: 22px 0 0; list-style: none; counter-reset: s; }
  .steps li { counter-increment: s; position: relative; padding: 10px 0 10px 44px; border-top: 1px solid var(--line); color: var(--soft); font-size: 15px; }
  .steps li::before { content: counter(s, decimal-leading-zero); position: absolute; left: 0; top: 10px; font: 600 13px var(--mono); color: var(--stop); }
  .side h4 { margin: 0 0 6px; font: 600 18px var(--display); } .side + .side { margin-top: 26px; }
  .side { border-left: 2px solid var(--line); padding-left: 18px; }

  /* surface */
  footer { position: relative; padding: 90px 0 60px; color: var(--soft); font-size: 13px; background: linear-gradient(180deg, ${water(3)}, #3AA6C2); overflow: hidden; }
  footer .waterline { top: auto; bottom: 0; transform: scaleY(-1); animation: none; }
  footer p { margin: 6px 0; max-width: 820px; } footer b { color: var(--text); }
  footer .surf { font: 800 clamp(28px, 4vw, 44px) var(--display); color: var(--text); letter-spacing: -.02em; margin-bottom: 18px; }
  footer a { color: var(--text); }

  /* depth gauge (desktop) */
  .gauge { position: fixed; right: 22px; top: 50%; transform: translateY(-50%); z-index: 15; height: 46vh; width: 44px; font-family: var(--mono); pointer-events: none; }
  .gauge .rail { position: absolute; right: 6px; top: 0; bottom: 0; width: 2px; background: rgba(255,255,255,.22); }
  .gauge .band { position: absolute; right: 0; width: 14px; background: rgba(255,176,32,.35); border-radius: 2px; }
  .gauge .tick { position: absolute; right: 12px; font-size: 10px; color: rgba(255,255,255,.5); transform: translateY(-50%); }
  .gauge .me { position: absolute; right: 0; transform: translateY(-50%); display: flex; align-items: center; gap: 6px; transition: top .12s linear; }
  .gauge .me b { font-size: 12px; color: #04324A; background: var(--foam); padding: 2px 6px; border-radius: 5px; white-space: nowrap; }
  .gauge .me i { width: 14px; height: 14px; border-radius: 50%; background: var(--foam); box-shadow: 0 0 0 4px rgba(159,243,232,.25); }
  .gauge.stop .me b { background: var(--stop); color: #2B1A00; } .gauge.stop .me i { background: var(--stop); box-shadow: 0 0 0 4px rgba(255,176,32,.3); }

  @media (max-width: 1240px) { .gauge { display: none; } }
  @media (max-width: 900px) {
    .hero-grid, .stopgrid { grid-template-columns: 1fr; }
    .computer { width: 260px; } .lcd .dep { font-size: 50px; }
    .log { grid-template-columns: 1fr; } .entry.big { grid-column: auto; grid-template-columns: 54px 1fr; } .entry.big p { grid-column: 2; grid-row: auto; } .entry.big:has(.fshot), .entry:has(.fshot) { grid-template-columns: 44px 1fr 92px; } .entry.big .fshot { grid-row: 1 / span 2; }
    .line-chain { grid-template-columns: 1fr; padding: 0 0 0 30px; } .line-chain::before { left: 6px; right: auto; top: 0; bottom: 0; border-top: 0; border-left: 2px dashed rgba(255,255,255,.3); }
    .node::before { top: 6px; left: -31px; } .panes { grid-template-columns: 1fr; }
    .chart { right: -320px; opacity: .7; }
  }
  @media (max-width: 680px) { .dive { min-width: 720px; } nav .links { display: none; } .rdate { margin-left: 0; width: 100%; } section { padding: 72px 0; } .wrap { padding: 0 20px; } .dive .marks text { font-size: 18px; } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } .dive .line { stroke-dashoffset: 0; } .dive .fast, .dive .stop, .dive .marks { opacity: 1; } .bubbles { display: none; } }
</style>
${lang === 'pl' ? `<script>try{var l=localStorage.getItem('lang');if(l==='en'||(!l&&!/^pl/i.test(navigator.language||'')))location.replace('en/'+location.hash)}catch(e){}</script>` : ''}
</head>
<body>
<nav id="nav"><div class="wrap">
  <a class="brand" href="#"><img src="${base}icon.png" alt="">SafetyStop</a>
  <div class="right">
    <div class="links"><a href="#funkcje">${T('Funkcje', 'Features')}</a>${SHOTS.length ? `<a href="#ekrany">${T('Ekrany', 'Screens')}</a>` : ''}<a href="#jak">${T('Jak działa', 'How it works')}</a><a href="#komputery">${T('Komputery', 'Computers')}</a><a href="#wersje">${T('Wersje', 'Versions')}</a><a href="#historia">${T('Historia', 'Story')}</a><a href="#pobierz">${T('Pobierz', 'Download')}</a><a href="${REPO}">GitHub</a></div>
    <div class="lang" aria-label="Language">${lang === 'pl' ? '<span>PL</span>' : `<a href="${other.href}" onclick="try{localStorage.setItem('lang','pl')}catch(e){}">PL</a>`}${lang === 'en' ? '<span>EN</span>' : `<a href="${other.href}" onclick="try{localStorage.setItem('lang','en')}catch(e){}">EN</a>`}</div>
  </div>
</div></nav>

<div class="gauge" id="gauge" aria-hidden="true"><div class="rail"></div><div class="band" style="top:${(3 / 20) * 100}%;height:${(3 / 20) * 100}%"></div>${[0, 5, 10, 15, 20].map((d) => `<span class="tick" style="top:${d * 5}%">${d}</span>`).join('')}<div class="me" id="me" style="top:0"><b id="meval">0.0 m</b><i></i></div></div>

<header class="hero" data-depth="${DEPTH.top}">
  <div class="rays"></div>
  <svg class="waterline" viewBox="0 0 2400 34" preserveAspectRatio="none" aria-hidden="true"><path d="${(() => { let d = 'M0 0V14'; for (let x = 0; x <= 2400; x += 60) d += `Q${x + 30} ${x % 120 ? 26 : 4} ${x + 60} 14`; return d + 'V0Z'; })()}"/></svg>
  ${contours}
  <div class="bubbles">${bubbles(16, 1)}</div>
  <div class="wrap">
    <div class="hero-grid">
      <div>
        <p class="kicker">${T('Logbook nurkowy · Android', 'Dive logbook · Android')}</p>
        <h1>${T('Każde nurkowanie kończy się na <em>5 metrach</em>.', 'Every dive ends at <em>5 metres</em>.')}</h1>
        <p class="lead">${T(`SafetyStop to logbook Twoich nurkowań. Zgrywa je z komputera przez Bluetooth albo importuje z DiverLog+, pokazuje, gdzie wynurzałeś się za szybko, i do każdego nurkowania sam podpowiada miejsce spośród ${fmt(sites.sites.length)} miejsc na świecie. Kopia trafia na Twój Dysk Google. Bez wpisywania „Manta Point” po raz dziesiąty.`, `SafetyStop is the logbook of your dives. It downloads them from your computer over Bluetooth or imports them from DiverLog+, shows where you ascended too fast and suggests the site of every dive from ${fmt(sites.sites.length)} dive sites worldwide. Backups go to your own Google Drive. No more typing "Manta Point" for the tenth time.`)}</p>
        <div class="cta"><a class="btn primary" href="${APK}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>${T('Pobierz APK', 'Download APK')}</a><a class="btn ghost" href="#wersje">${T('Co nowego w', 'What\'s new in')} ${esc(changelog.current)}</a></div>
        <ul class="facts"><li>v<b>${esc(changelog.current)}</b></li><li><b>${computers.count}</b> ${T('komputerów', 'computers')}</li><li><b>${fmt(sites.sites.length)}</b> ${T('miejsc offline', 'sites offline')}</li><li>PL · EN</li><li><a href="#historia">${T('made in Maldives', 'made in the Maldives')}</a></li><li>open source</li></ul>
      </div>
      <div class="computer" aria-hidden="true"><div class="lcd">
        <div class="asc"><i></i><i></i><i class="on"></i><i class="on"></i></div>
        <div class="lbl">${T('GŁĘBOKOŚĆ', 'DEPTH')}</div>
        <div class="dep">5.0<small>m</small></div>
        <div class="stopbox"><span>STOP</span><b id="stop">3:00</b></div>
        <div class="row"><span>MAX 18.4</span><span>47'</span><span>27°C</span></div>
      </div></div>
    </div>
    <div class="profile-wrap">${profileSvg}</div>
  </div>
</header>

<section id="funkcje" data-depth="${DEPTH.funkcje}" style="${sectionBg(4, 9)}"><div class="wrap">
  ${depthLabel('funkcje', T('zejście', 'descent'))}
  <h2>${T('Co jest w logbooku', 'What\'s in the logbook')}</h2>
  <p class="sub">${T('Wszystko, czego brakowało w DiverLog+, w jednej aplikacji, która działa też na łodzi bez internetu.', 'Everything DiverLog+ was missing, in one app that also works on the boat without internet.')}</p>
  <div class="log">${featureCards}</div>
</div></section>

${SHOTS.length ? `<section id="ekrany" data-depth="${DEPTH.ekrany}" style="${sectionBg(9, 11)}"><div class="wrap">
  ${depthLabel('ekrany', T('rozglądamy się', 'looking around'))}
  <h2>${T('Tak wygląda w telefonie', 'This is how it looks')}</h2>
  <p class="sub">${T(`Prawdziwe zrzuty aplikacji z emulatora Androida, z przykładowym logbookiem (30 nurkowań w 5 krajach). Robi je automatycznie GitHub Actions.`, `Real screenshots of the app on an Android emulator, with a sample logbook (30 dives in 5 countries). Taken automatically by GitHub Actions.`)}</p>
</div><div class="shots" tabindex="0" aria-label="${T('Zrzuty ekranu', 'Screenshots')}">${shotsHtml}</div></section>` : ''}

<section id="jak" data-depth="${DEPTH.jak}" style="${sectionBg(11, 16)}"><div class="wrap">
  ${depthLabel('jak', T('pod spodem', 'under the hood'))}
  <h2>${T('Od zegarka do Dysku', 'From the watch to your Drive')}</h2>
  <p class="sub">${T('Aplikacja prowadzi połączenie Bluetooth, a protokół komputera nurkowego obsługuje sprawdzona biblioteka libdivecomputer (ta sama, której używa Subsurface).', 'The app runs the Bluetooth connection and the proven libdivecomputer library (the same one Subsurface uses) speaks the dive computer protocol.')}</p>
  <div class="line-chain">
    <div class="node"><span class="k">01</span><h4>${T('Zegarek', 'Watch')}</h4><p>${T('Aqualung i330R / i770R ogłasza się po Bluetooth LE jako GD… / FQ…', 'Aqualung i330R / i770R advertise over Bluetooth LE as GD… / FQ…')}</p></div>
    <div class="node"><span class="k">02</span><h4>Bluetooth</h4><p>${T('react-native-ble-plx: skan, połączenie, MTU 517, zapis i powiadomienia GATT.', 'react-native-ble-plx: scan, connect, MTU 517, GATT writes and notifications.')}</p></div>
    <div class="node"><span class="k">03</span><h4>${T('Rdzeń (C)', 'Core (C)')}</h4><p>${T('libdivecomputer + warstwa SafetyStop: kolejka pakietów, PIN i kod dostępu, eksport nurkowań do JSON, log odporny na crash.', 'libdivecomputer + the SafetyStop layer: packet queue, PIN and access code, dive export to JSON, crash-proof log.')}</p></div>
    <div class="node"><span class="k">04</span><h4>${T('Moduł Expo', 'Expo module')}</h4><p>${T('Kotlin + JNI na Androidzie, Swift na iOS. Pobieranie na osobnym wątku.', 'Kotlin + JNI on Android, Swift on iOS. Downloads on a separate thread.')}</p></div>
    <div class="node"><span class="k">05</span><h4>${T('Aplikacja', 'App')}</h4><p>${T('Expo Router, SQLite, wykresy SVG, mapa Leaflet (OSM + satelita), kopia na Dysku Google, aktualizacje EAS Update.', 'Expo Router, SQLite, SVG charts, Leaflet map (OSM + satellite), Google Drive backup, EAS Update.')}</p></div>
  </div>
  <div class="panes">
    <div class="pane"><h4>${T('Dane miejsc nurkowych', 'Dive site data')}</h4><p class="note">${T(`Miejsca oznaczone jako nurkowe w OpenStreetMap, nazwane rafy, wraki (także z map morskich) i cenoty z OpenStreetMap, GeoNames i Wikidata jako kandydaci, ręcznie sprawdzone miejsca z aliasami nazw. Wyszukiwanie online na żądanie: Photon (komoot) na danych OpenStreetMap. Kraje z Natural Earth. Baza budowana automatycznie przez GitHub Actions (stan: ${esc(sites.generated)}).`, `Sites tagged for diving in OpenStreetMap, named reefs, wrecks (also from nautical charts) and cenotes from OpenStreetMap, GeoNames and Wikidata as candidates, hand-checked sites with name aliases. Online search on demand: Photon (komoot) on OpenStreetMap data. Countries from Natural Earth. Built automatically by GitHub Actions (as of ${esc(sites.generated)}).`)}</p></div>
    <div class="pane"><h4>${T('Import z DiverLog+ krok po kroku', 'DiverLog+ import step by step')}</h4><ol class="note">${[
      T('W DiverLog+ zgraj nurkowania z komputera, jak zwykle.', 'In DiverLog+ download the dives from your computer, as usual.'),
      T('W DiverLog+ zaloguj się do DiveCloud (w ustawieniach konta) i zsynchronizuj logbook.', 'In DiverLog+ sign in to DiveCloud (in the account settings) and sync the logbook.'),
      T('Na divecloud.net, w „Files &amp; folders”, sprawdź, że widać wszystkie nurkowania.', 'On divecloud.net, under “Files &amp; folders”, check that all dives are there.'),
      T('W SafetyStop: Więcej → Import nurkowań → „Zaloguj do DiveCloud i pobierz wszystko”. Logujesz się raz, potem aplikacja robi to sama.', 'In SafetyStop: More → Import dives → “Sign in to DiveCloud and download everything”. You sign in once, then the app does it by itself.'),
      T('Poczekaj: cała historia z profilami, GPS i miejscami trafia do logbooka. Zgrywanie z zegarka nie jest potrzebne.', 'Wait: the whole history with profiles, GPS and sites lands in the logbook. No download from the watch is needed.'),
    ].map((x) => `<li>${x}</li>`).join('')}</ol></div>
    <div class="pane"><h4>${T('Twoje dane', 'Your data')}</h4><p class="note">${T('Logbook jest w telefonie. Kopia idzie na Twój własny Dysk Google (aplikacja widzi tylko swoje pliki). Do grupy trafiają tylko miejsca, które sam zaznaczysz; nurkowania zostają prywatne.', 'The logbook lives on your phone. Backups go to your own Google Drive (the app only sees its own files). A group only gets the sites you check yourself; your dives stay private.')}</p></div>
    <div class="pane"><h4>${T('Aktualizacje', 'Updates')}</h4><p class="note">${T(`Wersja <b>${esc(changelog.current)}</b> = APK ${esc(latestBuild?.version ?? '')} + aktualizacje w tle. Nowy APK jest potrzebny tylko przy zmianach w kodzie natywnym; wersja wykonawcza liczona z fingerprintu pilnuje zgodności.`, `Version <b>${esc(changelog.current)}</b> = APK ${esc(latestBuild?.version ?? '')} + background updates. A new APK is only needed for native code changes; a fingerprint-based runtime version keeps them compatible.`)}</p></div>
  </div>
</div></section>

<section id="komputery" data-depth="${DEPTH.komputery}" style="${sectionBg(16, 18)}"><div class="wrap">
  ${depthLabel('komputery', T('dno', 'bottom'))}
  <h2>${T('Wspierane komputery', 'Supported computers')}</h2>
  <p class="sub">${T(`${computers.count} komputerów nurkowych z Bluetooth od ${computers.vendors.length} producentów. Protokoły pochodzą z libdivecomputer, tej samej biblioteki, której używa Subsurface. Aqualung i330R jest sprawdzony na prawdziwym sprzęcie (53 nurkowania za pierwszym razem); pozostałe czekają na pierwszy test.`, `${computers.count} Bluetooth dive computers from ${computers.vendors.length} brands. The protocols come from libdivecomputer, the same library Subsurface uses. The Aqualung i330R is tested on real hardware (53 dives on the first try); the others are waiting for their first test.`)}</p>
  <div class="legend"><span class="model ok">${T('działa', 'works')} · ${statusCount('tested')}</span><span class="model exp">${T('powinien działać (ten sam protokół)', 'should work (same protocol)')} · ${statusCount('expected')}</span><span class="model wip">${T('eksperymentalnie', 'experimental')} · ${statusCount('experimental')}</span><span class="model no">${T('jeszcze nie (OSTC, Cressi)', 'not yet (OSTC, Cressi)')} · ${statusCount('unsupported')}</span></div>
  <div class="vendors">${computersHtml}</div>
  <p class="note" style="margin-top:16px">${T(`Masz komputer „eksperymentalny”? Spróbuj zgrać nurkowania, a jeśli się nie uda, włącz szczegółowy log w Diagnostyce i <a href="${REPO}/issues">wyślij go w zgłoszeniu</a>.`, `Have an "experimental" computer? Try downloading dives; if it fails, turn on the detailed log in Diagnostics and <a href="${REPO}/issues">send it in an issue</a>.`)}</p>
</div></section>

<section id="wersje" data-depth="${DEPTH.wersje}" style="${sectionBg(18, 10)}"><div class="wrap">
  ${depthLabel('wersje', T('wynurzanie · 9 m/min', 'ascent · 9 m/min'))}
  <h2>${T('Historia wersji', 'Version history')}</h2>
  <p class="sub">${T('Każda wersja z listą funkcji i commitami. „Nowy APK” wymaga instalacji, „aktualizacja w tle” przychodzi sama po uruchomieniu aplikacji. Pierwsze buildy miały domyślny numer 1.0.0 z szablonu, dlatego 0.2.0 jest późniejsza.', 'Every version with its features and commits. A "new APK" needs installing; a "background update" arrives by itself when the app starts. Older entries are in Polish. The first builds had the template\'s default number 1.0.0, which is why 0.2.0 came later.')}</p>
  <div class="timeline">${releaseHtml}</div>
</div></section>

<section id="historia" data-depth="${DEPTH.historia}" style="${sectionBg(10, 10)}"><div class="wrap">
  ${depthLabel('historia', T('skąd to się wzięło', 'where it came from'))}
  <h2>${T('Powstała na Malediwach', 'Born in the Maldives')}</h2>
  <div class="story">
    <figure class="art">${MALDIVES_SVG.replace('<svg ', `<svg role="img" aria-label="${T('Łódź safari o zachodzie słońca, nurek z telefonem na przystanku 5 m, manta, rekin rafowy i płaszczki na piasku', 'A safari boat at sunset, a diver with a phone on the 5 m stop, a manta, a reef shark and stingrays on the sand')}" `)}</figure>
    <div class="tale">
      <p class="kicker">${T('Malediwy · nurkowe safari · grudzień 2026', 'Maldives · dive safari · December 2026')}</p>
      <p>${T('SafetyStop nie powstał przy biurku. Urodził się na Malediwach, na pokładzie łodzi nurkowego safari, gdzie dzień wyznaczają odprawy, zejścia i przerwy powierzchniowe.', 'SafetyStop was not made at a desk. It was born in the Maldives, on the deck of a dive safari boat, where the day is set by briefings, descents and surface intervals.')}</p>
      <p>${T('Cały kod był pisany <b>promptami na telefonie</b>, w przerwach między nurkowaniami: z mokrymi włosami, ręcznikiem na ramionach i komputerem nurkowym jeszcze na nadgarstku. Rano <b>manty</b> krążące nad stacją czyszczenia, w kanale <b>rekiny rafowe</b> stojące w prądzie, na piasku <b>płaszczki</b> i orlenie plamiste przelatujące nad rafą.', 'All of the code was written <b>with prompts on a phone</b>, between dives: wet hair, a towel over the shoulders and the dive computer still on the wrist. <b>Mantas</b> circling the cleaning station in the morning, <b>reef sharks</b> holding in the channel current, <b>stingrays</b> on the sand and spotted eagle rays gliding over the reef.')}</p>
      <p>${T('Po wynurzeniu nowa wersja, a następne nurkowanie było od razu jej testem: zgrywanie z i330R jeszcze na łodzi, miejsce nurkowania, profil i przystanek na 5 metrach. Stąd nazwa.', 'After surfacing, a new version, and the next dive was its first test: download from the i330R still on the boat, the dive site, the profile and the stop at 5 metres. Hence the name.')}</p>
    </div>
  </div>
</div></section>

<section id="dev" data-depth="${DEPTH.dev}" style="${sectionBg(10, 6)}"><div class="wrap">
  ${depthLabel('dev', T('dla deweloperów', 'for developers'))}
  <h2>${T('Kod jest otwarty', 'The code is open')}</h2>
  <div class="two">
    <div><pre>git clone --recursive ${REPO}.git
cd SafetyStop && npm install
npm run test:native     # ${T('testy rdzenia C', 'C core tests')}
npx expo run:android    # development build</pre></div>
    <div class="side"><p class="note" style="margin-top:0">${T('Commit na <code>main</code> z tagiem w opisie uruchamia GitHub Actions:', 'A commit on <code>main</code> with a tag in its message runs GitHub Actions:')}</p>
      <p class="note"><span class="tag build">[build]</span> ${T('nowy APK w Expo (EAS Build)', 'new APK in Expo (EAS Build)')}<br><span class="tag update">[update]</span> ${T('aktualizacja w tle (EAS Update)', 'background update (EAS Update)')}<br><span class="tag sites">[sites]</span> ${T('przebudowa bazy miejsc nurkowych', 'rebuild the dive site database')}<br><span class="tag">[i18n]</span> ${T('teksty aplikacji: <code>node scripts/i18n_check.mjs</code> pokazuje brakujące tłumaczenia', 'app texts: <code>node scripts/i18n_check.mjs</code> lists missing translations')}</p></div>
  </div>
</div></section>

<section id="pobierz" data-depth="${DEPTH.pobierz}" style="${sectionBg(6, 3)}"><div class="stopband"></div><div class="bubbles">${bubbles(10, 7)}</div><div class="wrap">
  ${depthLabel('pobierz', T('przystanek bezpieczeństwa', 'safety stop'))}
  <div class="stopgrid">
    <div>
      <h2>${T('Trzy minuty na instalację', 'Three minutes to install')}</h2>
      <div class="timer" id="timer">3:00</div>
      <p class="note">${T(`Najnowszy APK: wersja ${esc(latestBuild?.version ?? '')} (build ${latestBuild?.build ?? '?'}) + aktualizacje w tle do ${esc(changelog.current)}. Telefony arm64 (praktycznie wszystkie z ostatnich lat).`, `Latest APK: version ${esc(latestBuild?.version ?? '')} (build ${latestBuild?.build ?? '?'}) + background updates to ${esc(changelog.current)}. arm64 phones (practically every phone from recent years).`)}</p>
      <a class="btn primary" href="${APK}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>${T('Pobierz SafetyStop.apk', 'Download SafetyStop.apk')}</a>
    </div>
    <div>
      <ol class="steps">${T('<li>Otwórz ten link na telefonie i pobierz plik.</li><li>Otwórz pobrany plik i zezwól przeglądarce na instalację aplikacji z nieznanych źródeł.</li><li>Po uruchomieniu aplikacja sama pobierze najnowszą aktualizację.</li><li>W Więcej → Konto i chmura zaloguj się przez Google, żeby mieć kopię na Dysku.</li>', '<li>Open this link on your phone and download the file.</li><li>Open the downloaded file and allow the browser to install apps from unknown sources.</li><li>When started, the app downloads the latest update by itself.</li><li>In More → Account and cloud, sign in with Google to get backups on Drive.</li>')}</ol>
      <div class="side" style="margin-top:26px"><h4>iOS</h4><p class="note">${T('Kod działa też na iPhonie, ale instalacja wymaga konta Apple Developer (TestFlight). Na razie tylko Android.', 'The code also runs on iPhone, but installing needs an Apple Developer account (TestFlight). Android only for now.')}</p></div>
      <div class="side"><h4>${T('Wszystkie wersje', 'All versions')}</h4><p class="note">${T(`Poprzednie APK są w <a href="${REPO}/releases">wydaniach na GitHubie</a>.`, `Older APKs are in the <a href="${REPO}/releases">GitHub releases</a>.`)}</p></div>
    </div>
  </div>
</div></section>

<footer data-depth="${DEPTH.foot}"><div class="wrap">
  <div class="surf">${T('Powierzchnia. Dobre nurkowanie.', 'Surfaced. Good dive.')}</div>
  <p>${T('Napisana promptami na telefonie, w przerwach między nurkowaniami na Malediwach.', 'Written with prompts on a phone, between dives in the Maldives.')}</p>
  <p><b>SafetyStop</b> · ${T('logbook nurkowy', 'dive logbook')} · by <a href="https://davit.com.pl">DavIT Futures</a> · <a href="${REPO}">${REPO.replace('https://', '')}</a></p>
  <p>${T('Komunikacja z komputerami: libdivecomputer (LGPL-2.1). Miejsca: © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Wikidata (CC0), Natural Earth, wyszukiwanie online: Photon (komoot). Mapa: Leaflet, kafelki © OpenStreetMap contributors, zdjęcia satelitarne © Esri.', 'Computer communication: libdivecomputer (LGPL-2.1). Sites: © OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Wikidata (CC0), Natural Earth, online search: Photon (komoot). Map: Leaflet, tiles © OpenStreetMap contributors, satellite imagery © Esri.')}</p>
  <p>${T(`Czas „nie leć przed” to minimalne przerwy wg DAN; zawsze ważniejszy jest czas no-fly z komputera nurkowego. Strona wygenerowana ${new Date().toISOString().slice(0, 10)}.`, `"Don't fly before" uses the DAN minimum intervals; the no-fly time on your dive computer always comes first. Page generated ${new Date().toISOString().slice(0, 10)}.`)}</p>
</div></footer>
<script>
(function () {
  var nav = document.getElementById('nav'), me = document.getElementById('me'), val = document.getElementById('meval'), gauge = document.getElementById('gauge');
  var layers = [].slice.call(document.querySelectorAll('[data-depth]'));
  function onScroll() {
    nav.classList.toggle('solid', scrollY > 40);
    var y = scrollY + innerHeight * 0.45, d = 0;
    for (var i = 0; i < layers.length; i++) {
      var a = layers[i], b = layers[i + 1], top = a.offsetTop, d0 = +a.dataset.depth;
      if (!b) { d = d0; break; }
      if (y < b.offsetTop) { var t = Math.max(0, (y - top) / (b.offsetTop - top)); d = d0 + (+b.dataset.depth - d0) * t; break; }
    }
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) d = 0;
    me.style.top = (d / 20 * 100) + '%';
    val.textContent = d.toFixed(1) + ' m';
    gauge.classList.toggle('stop', d >= 3 && d <= 6);
  }
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();
  var left = 180, stop = document.getElementById('stop'), timer = document.getElementById('timer');
  setInterval(function () {
    left = left > 0 ? left - 1 : 180;
    var s = Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2);
    stop.textContent = s; timer.textContent = s;
  }, 1000);
})();
</script>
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
writeFileSync(join(OUT, 'CNAME'), `${DOMAIN}\n`);
copyFileSync('assets/icon.png', join(OUT, 'icon.png'));
writeFileSync(join(OUT, 'maldives.svg'), MALDIVES_SVG);
if (existsSync('assets/screens')) cpSync('assets/screens', join(OUT, 'screens'), { recursive: true });
console.log(`site: ${join(OUT, 'index.html')} + en/ (${Math.round(pl.length / 1024)} KB, ${commits.length} commits, ${releases.length} releases)`);
