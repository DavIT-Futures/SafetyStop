import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/**
 * SafetyStop logo: a diver hanging horizontally at the 5 m stop (the dashed
 * orange line), bubbles rising to the surface. Drawn on a 64×64 grid.
 */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id="ssWater" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3FD6C8" />
          <Stop offset="0.45" stopColor="#0B8F84" />
          <Stop offset="1" stopColor="#063A46" />
        </LinearGradient>
      </Defs>
      <Rect width="64" height="64" rx="15" fill="url(#ssWater)" />
      <Path d="M5 13c4.5-3 9-3 13.5 0s9 3 13.5 0 9-3 13.5 0 9 3 13.5 0" stroke="#E9FFFC" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <Path d="M7 47H57" stroke="#FFB703" strokeWidth="2.4" strokeDasharray="4 3.4" strokeLinecap="round" />
      <Circle cx="11.5" cy="27" r="2.1" fill="#E9FFFC" opacity={0.9} />
      <Circle cx="14" cy="21.5" r="1.6" fill="#E9FFFC" opacity={0.75} />
      <Circle cx="11.8" cy="17.5" r="1.1" fill="#E9FFFC" opacity={0.6} />
      <Rect x="24" y="28.6" width="15" height="4.8" rx="2.4" fill="#FFB703" />
      <Rect x="18" y="32.4" width="27" height="7.2" rx="3.6" fill="#E9FFFC" />
      <Path d="M44 34.2L52 32.6M44 37.8L52 38.6" stroke="#E9FFFC" strokeWidth="3" strokeLinecap="round" />
      <Path d="M51.5 30.6L60 27.6L59 33.4Z" fill="#E9FFFC" />
      <Path d="M51.5 37.6L60 39.6L58 44.4Z" fill="#E9FFFC" />
      <Circle cx="15.6" cy="35.4" r="5" fill="#E9FFFC" />
      <Rect x="10.4" y="33.6" width="4.4" height="3.2" rx="1.2" fill="#063A46" />
      <Path d="M22.5 39.4L16.5 43.2" stroke="#E9FFFC" strokeWidth="2.8" strokeLinecap="round" />
    </Svg>
  );
}

/** The same drawing as an SVG string, for the PDF and the website. */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3FD6C8"/><stop offset="0.45" stop-color="#0B8F84"/><stop offset="1" stop-color="#063A46"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#w)"/><path d="M5 13c4.5-3 9-3 13.5 0s9 3 13.5 0 9-3 13.5 0 9 3 13.5 0" stroke="#E9FFFC" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M7 47H57" stroke="#FFB703" stroke-width="2.4" stroke-dasharray="4 3.4" stroke-linecap="round"/><circle cx="11.5" cy="27" r="2.1" fill="#E9FFFC" opacity="0.9"/><circle cx="14" cy="21.5" r="1.6" fill="#E9FFFC" opacity="0.75"/><circle cx="11.8" cy="17.5" r="1.1" fill="#E9FFFC" opacity="0.6"/><rect x="24" y="28.6" width="15" height="4.8" rx="2.4" fill="#FFB703"/><rect x="18" y="32.4" width="27" height="7.2" rx="3.6" fill="#E9FFFC"/><path d="M44 34.2L52 32.6M44 37.8L52 38.6" stroke="#E9FFFC" stroke-width="3" stroke-linecap="round"/><path d="M51.5 30.6L60 27.6L59 33.4Z" fill="#E9FFFC"/><path d="M51.5 37.6L60 39.6L58 44.4Z" fill="#E9FFFC"/><circle cx="15.6" cy="35.4" r="5" fill="#E9FFFC"/><rect x="10.4" y="33.6" width="4.4" height="3.2" rx="1.2" fill="#063A46"/><path d="M22.5 39.4L16.5 43.2" stroke="#E9FFFC" stroke-width="2.8" stroke-linecap="round"/></svg>`;
