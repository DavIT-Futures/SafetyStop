import { forwardRef } from 'react';
import Svg, { Circle, Defs, G, Image, Line, LinearGradient, Mask, Path, Rect, Stop, Text, TSpan } from 'react-native-svg';

import type { DiveDetail } from '@/db/database';
import type { DiveAnalysis } from '@/dive/analysis';
import { formatDate, formatTime } from '@/dive/summary';
import { tr } from '@/i18n';
import { labelAt, MAP_ATTRIBUTION, type PlaceMap } from '@/share/placeMap';

export const CARD_W = 1080;
export const CARD_H = 1350;

const INK = '#FFFFFF';
const SOFT = '#A8EDE5';
const ORANGE = '#FFB703';

/** Splits a name into at most two lines of about `max` characters. */
function lines(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [''];
  for (const w of words) {
    const cur = out[out.length - 1];
    if (!cur) out[out.length - 1] = w;
    else if ((cur + ' ' + w).length <= max) out[out.length - 1] = `${cur} ${w}`;
    else if (out.length < 2) out.push(w);
    else {
      out[1] = `${out[1]} ${w}`;
    }
  }
  if (out[1] && out[1].length > max) out[1] = `${out[1].slice(0, max - 1)}…`;
  return out;
}

/** The logo drawing (64×64), same as components/brand/Logo. */
function LogoMark({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${size / 64})`}>
      <Rect width="64" height="64" rx="15" fill="#0B8F84" />
      <Path d="M5 13c4.5-3 9-3 13.5 0s9 3 13.5 0 9-3 13.5 0 9 3 13.5 0" stroke="#E9FFFC" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <Path d="M7 47H57" stroke={ORANGE} strokeWidth="2.4" strokeDasharray="4 3.4" strokeLinecap="round" />
      <Circle cx="11.5" cy="27" r="2.1" fill="#E9FFFC" opacity={0.9} />
      <Circle cx="14" cy="21.5" r="1.6" fill="#E9FFFC" opacity={0.75} />
      <Rect x="24" y="28.6" width="15" height="4.8" rx="2.4" fill={ORANGE} />
      <Rect x="18" y="32.4" width="27" height="7.2" rx="3.6" fill="#E9FFFC" />
      <Path d="M44 34.2L52 32.6M44 37.8L52 38.6" stroke="#E9FFFC" strokeWidth="3" strokeLinecap="round" />
      <Path d="M51.5 30.6L60 27.6L59 33.4Z" fill="#E9FFFC" />
      <Path d="M51.5 37.6L60 39.6L58 44.4Z" fill="#E9FFFC" />
      <Circle cx="15.6" cy="35.4" r="5" fill="#E9FFFC" />
      <Rect x="10.4" y="33.6" width="4.4" height="3.2" rx="1.2" fill="#063A46" />
      <Path d="M22.5 39.4L16.5 43.2" stroke="#E9FFFC" strokeWidth="2.8" strokeLinecap="round" />
    </G>
  );
}

export type DiveCardProps = {
  dive: DiveDetail;
  analysis: DiveAnalysis;
  place: string | null;
  showGps: boolean;
  /** Satellite map of the spot behind the title (CARD_MAP frame), when made. */
  map?: PlaceMap | null;
};

/** Frame of the map at the top of the card: the dive spot on the right, the title on the left. */
export const CARD_MAP = { w: CARD_W, h: 600, anchor: { x: 0.8, y: 0.42 }, pad: 70, closeZoom: 15 };

/** A label on the map: white text on a dark pill. */
function MapLabel({ x, y, text, size, anchor }: { x: number; y: number; text: string; size: number; anchor: 'start' | 'end' }) {
  const w = text.length * size * 0.58 + size * 0.8;
  const left = anchor === 'start' ? x - size * 0.4 : x - w + size * 0.4;
  return (
    <G>
      <Rect x={left} y={y - size * 1.05} width={w} height={size * 1.45} rx={size * 0.35} fill="#03202B" opacity={0.72} />
      <Text x={x} y={y} fill={INK} fontSize={size} fontWeight="700" textAnchor={anchor}>
        {text}
      </Text>
    </G>
  );
}

/**
 * A 1080×1350 (4:5, Instagram) picture of one dive: site, date, the numbers
 * and the profile with the 5 m stop. Rendered as SVG and saved as PNG.
 */
export const DiveCard = forwardRef<Svg, DiveCardProps & { width: number }>(function DiveCard({ dive, analysis, place, showGps, map, width }, ref) {
  const name = dive.siteName ?? tr('Nurkowanie #{number}', { number: dive.number });
  const nameLines = lines(name, 20);
  const big = nameLines.length === 1 || Math.max(...nameLines.map((l) => l.length)) <= 18;
  const nameSize = big ? 78 : 64;
  const gas = dive.raw.gasmixes[0];
  const gasText = gas && gas.o2 > 21.5 ? `EAN${Math.round(gas.o2)}` : tr('Powietrze');

  // Profile box
  const px = 64;
  const pw = CARD_W - 128;
  const py = 790;
  const ph = 380;
  const pts = analysis.points;
  const tMax = Math.max(1, pts.length ? pts[pts.length - 1].t : 1);
  const dMax = Math.max(6, ...pts.map((p) => p.depth)) * 1.08;
  const X = (t: number) => px + (t / tMax) * pw;
  const Y = (d: number) => py + (d / dMax) * ph;
  let line = '';
  for (const p of pts) line += `${line ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.depth).toFixed(1)}`;
  const area = pts.length ? `${line}L${X(tMax).toFixed(1)} ${py}L${px} ${py}Z` : '';
  const deepest = pts.reduce((a, b) => (b.depth > a.depth ? b : a), pts[0] ?? { t: 0, depth: 0 });
  const stopDone = analysis.safetyStopSec >= 180;

  const stats = [
    { v: dive.maxDepth?.toFixed(1) ?? '–', u: 'm', l: tr('maks. głęb.') },
    { v: dive.durationSec ? String(Math.round(dive.durationSec / 60)) : '–', u: 'min', l: tr('czas') },
    { v: dive.tempMin !== null ? dive.tempMin.toFixed(0) : '–', u: '°C', l: tr('woda') },
    { v: gasText, u: '', l: tr('gaz') },
  ];
  const nameTop = 300;
  const after = nameTop + (nameLines.length - 1) * (nameSize + 8);
  const position =
    dive.lat !== null && dive.lon !== null ? { lat: dive.lat, lon: dive.lon } : dive.siteLat !== null && dive.siteLon !== null ? { lat: dive.siteLat, lon: dive.siteLon } : null;

  return (
    <Svg ref={ref} width={width} height={(width * CARD_H) / CARD_W} viewBox={`0 0 ${CARD_W} ${CARD_H}`}>
      <Defs>
        <LinearGradient id="cardBg" x1="0" y1="0" x2="0.4" y2="1">
          <Stop offset="0" stopColor="#0C6E70" />
          <Stop offset="0.55" stopColor="#073D4C" />
          <Stop offset="1" stopColor="#03202B" />
        </LinearGradient>
        <LinearGradient id="cardDepth" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3FD6C8" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#3FD6C8" stopOpacity="0.05" />
        </LinearGradient>
      </Defs>
      <Rect width={CARD_W} height={CARD_H} fill="url(#cardBg)" />

      {/* map of the spot, fading into the card */}
      {map ? (
        <G>
          <Defs>
            <LinearGradient id="mapFadeV" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="0.62" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="mapShade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#03202B" stopOpacity="0.82" />
              <Stop offset="0.55" stopColor="#03202B" stopOpacity="0.35" />
              <Stop offset="1" stopColor="#03202B" stopOpacity="0.05" />
            </LinearGradient>
            <Mask id="mapMask" maskUnits="userSpaceOnUse" x="0" y="0" width={map.w} height={map.h}>
              <Rect width={map.w} height={map.h} fill="url(#mapFadeV)" />
            </Mask>
          </Defs>
          <G mask="url(#mapMask)">
            {map.tiles.map((t, i) => (
              <Image key={i} href={t.uri} x={t.left} y={t.top} width={t.size + 1} height={t.size + 1} />
            ))}
            <Rect width={map.w} height={map.h} fill="url(#mapShade)" />
          </G>
          {map.near
            ? (() => {
                const l = labelAt(map.near, map.w, 34, map.near.name);
                return (
                  <G>
                    <Circle cx={map.near.x} cy={map.near.y} r={9} fill={INK} stroke="#03202B" strokeWidth={4} />
                    <MapLabel x={l.x} y={l.y} text={map.near.name} size={34} anchor={l.anchor} />
                  </G>
                );
              })()
            : null}
          <Circle cx={map.dive.x} cy={map.dive.y} r={34} fill={ORANGE} opacity={0.3} />
          <Circle cx={map.dive.x} cy={map.dive.y} r={17} fill={ORANGE} stroke="#03202B" strokeWidth={6} />
          {map.area ? (
            <Text x={CARD_W - 64} y={map.h - 74} fill={SOFT} fontSize={26} fontWeight="700" textAnchor="end">
              {map.area}
            </Text>
          ) : null}
          <Text x={CARD_W - 64} y={map.h - 40} fill={SOFT} fontSize={18} textAnchor="end" opacity={0.7}>
            {MAP_ATTRIBUTION}
          </Text>
        </G>
      ) : null}

      {/* brand */}
      <LogoMark x={64} y={60} size={96} />
      <Text x={184} y={106} fill={INK} fontSize={44} fontWeight="800">
        SafetyStop
      </Text>
      <Text x={184} y={146} fill={SOFT} fontSize={26}>
        by DavIT Futures
      </Text>
      <Text x={CARD_W - 64} y={118} fill={INK} fontSize={64} fontWeight="800" textAnchor="end" opacity={0.9}>
        #{dive.number}
      </Text>

      {/* site */}
      {nameLines.map((l, i) => (
        <Text key={i} x={64} y={nameTop + i * (nameSize + 8)} fill={INK} fontSize={nameSize} fontWeight="800">
          {l}
        </Text>
      ))}
      {place ? (
        <Text x={64} y={after + 62} fill={SOFT} fontSize={38} fontWeight="600">
          {place}
        </Text>
      ) : null}
      <Text x={64} y={after + (place ? 116 : 62)} fill={INK} fontSize={34} opacity={0.85}>
        {`${formatDate(dive.datetime)} · ${formatTime(dive.datetime)}`}
      </Text>

      {/* numbers */}
      {stats.map((s, i) => {
        const x = 64 + i * ((CARD_W - 128) / 4);
        return (
          <G key={s.l}>
            <Text x={x} y={650} fill={INK} fontSize={s.v.length > 5 ? 54 : 72} fontWeight="800">
              {s.v}
              {s.u ? (
                <TSpan fontSize={32} fontWeight="600" fill={SOFT}>
                  {` ${s.u}`}
                </TSpan>
              ) : null}
            </Text>
            <Text x={x} y={694} fill={SOFT} fontSize={26} fontWeight="600">
              {s.l.toUpperCase()}
            </Text>
          </G>
        );
      })}

      {/* profile */}
      <Line x1={px} x2={px + pw} y1={py} y2={py} stroke={SOFT} strokeOpacity={0.5} strokeWidth={2} />
      {area ? <Path d={area} fill="url(#cardDepth)" /> : null}
      {dMax > 5 ? (
        <G>
          <Line x1={px} x2={px + pw} y1={Y(5)} y2={Y(5)} stroke={ORANGE} strokeWidth={3} strokeDasharray="14 10" />
          <Text x={px + pw * 0.5} y={Y(5) - 12} fill={ORANGE} fontSize={26} fontWeight="700" textAnchor="middle">
            {stopDone ? tr('5 m · przystanek ✓') : '5 m'}
          </Text>
        </G>
      ) : null}
      {line ? <Path d={line} stroke="#E9FFFC" strokeWidth={5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {pts.length ? (
        <G>
          <Circle cx={X(deepest.t)} cy={Y(deepest.depth)} r={10} fill={ORANGE} stroke="#03202B" strokeWidth={4} />
          <Text
            x={Math.min(px + pw - 10, Math.max(px + 10, X(deepest.t)))}
            y={Math.min(py + ph + 40, Y(deepest.depth) + 50)}
            fill={INK}
            fontSize={30}
            fontWeight="700"
            textAnchor={X(deepest.t) > px + pw * 0.8 ? 'end' : X(deepest.t) < px + pw * 0.2 ? 'start' : 'middle'}
          >
            {`${deepest.depth.toFixed(1)} m`}
          </Text>
        </G>
      ) : null}

      {/* footer */}
      <Line x1={64} x2={CARD_W - 64} y1={1232} y2={1232} stroke={SOFT} strokeOpacity={0.25} strokeWidth={2} />
      <Text x={64} y={1284} fill={SOFT} fontSize={26}>
        {showGps && position ? `${position.lat.toFixed(4)}, ${position.lon.toFixed(4)}` : tr('logbook nurkowy')}
      </Text>
      <Text x={CARD_W - 64} y={1284} fill={SOFT} fontSize={26} textAnchor="end">
        davit.com.pl
      </Text>
    </Svg>
  );
});
