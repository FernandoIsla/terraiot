import React from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AppPalette } from '../theme/colors';

interface Props {
  humidity: number;
  minHumidity: number;
  maxHumidity: number;
  palette: AppPalette;
}

const TOTAL_BARS = 24;
const W = 180;
const H = 24;

export function HumidityMeter({
  humidity,
  minHumidity,
  maxHumidity,
  palette,
}: Props) {
  const clamped = Math.max(0, Math.min(100, humidity));
  const outOfRange = clamped < minHumidity || clamped > maxHumidity;

  const gap = 3.2;
  const barW = (W - gap * (TOTAL_BARS - 1)) / TOTAL_BARS;

  const inactiveFill = palette.isDark
    ? 'rgba(255, 255, 255, 0.09)'
    : 'rgba(15, 23, 42, 0.09)';

  const inactiveSafeFill = palette.isDark
    ? 'rgba(255, 255, 255, 0.17)'
    : 'rgba(15, 23, 42, 0.16)';

  const gradStart = outOfRange ? '#D97706' : '#0369A1';
  const gradEnd = outOfRange ? '#F59E0B' : '#0EA5E9';

  return (
    <View style={{ width: '100%', height: H, justifyContent: 'center' }}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <LinearGradient id="humScaleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={gradStart} />
            <Stop offset="100%" stopColor={gradEnd} />
          </LinearGradient>
        </Defs>

        {Array.from({ length: TOTAL_BARS }, (_, i) => {
          const pct = ((i + 0.5) / TOTAL_BARS) * 100;
          const isLit = pct <= clamped;
          const inSafeZone = pct >= minHumidity && pct <= maxHumidity;

          const barH = inSafeZone ? 20 : 13;
          const y = H - barH;
          const x = i * (barW + gap);

          return (
            <Rect
              key={i}
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={barW / 2}
              fill={
                isLit
                  ? 'url(#humScaleGrad)'
                  : inSafeZone
                  ? inactiveSafeFill
                  : inactiveFill
              }
            />
          );
        })}
      </Svg>
    </View>
  );
}
