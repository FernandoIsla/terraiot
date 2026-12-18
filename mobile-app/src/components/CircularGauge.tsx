import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { HabitatStatus } from '../types/habitat';
import { AppPalette, FONTS } from '../theme/colors';

interface Props {
  temperature: number;
  minTemp: number;
  maxTemp: number;
  status: HabitatStatus;
  palette: AppPalette;
}

const SIZE = 244;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R_MAIN = 98;
const R_INNER = 81;
const STROKE = 11;

const START_DEG = 135;
const SWEEP_DEG = 270;
const MIN_SCALE = 5;
const MAX_SCALE = 45;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const sweep = Math.max(1, Math.min(359, endDeg - startDeg));
  const s = polar(cx, cy, r, startDeg);
  const e = polar(cx, cy, r, startDeg + sweep);
  const large = sweep > 180 ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

function tempToDeg(temp: number) {
  const ratio = Math.max(0, Math.min(1, (temp - MIN_SCALE) / (MAX_SCALE - MIN_SCALE)));
  return START_DEG + ratio * SWEEP_DEG;
}

export function CircularGauge({
  temperature,
  minTemp,
  maxTemp,
  status,
  palette,
}: Props) {
  const scheme =
    status === 'CRITICAL_HEAT' || status === 'SENSOR_ERROR'
      ? {
          c1: '#EA580C',
          c2: '#DC2626',
          labelColor: palette.heat,
          word: status === 'SENSOR_ERROR' ? 'Revisar sensor' : 'Calor excesivo',
        }
      : status === 'CRITICAL_COLD'
      ? {
          c1: '#0284C7',
          c2: '#2563EB',
          labelColor: palette.cold,
          word: 'Muy frío',
        }
      : status === 'WARNING_HUMIDITY'
      ? {
          c1: '#D97706',
          c2: '#F59E0B',
          labelColor: palette.warn,
          word: 'Revisar humedad',
        }
      : {
          c1: '#0D9488',
          c2: '#16A34A',
          labelColor: palette.ok,
          word: 'Clima ideal',
        };

  const trackD = arcPath(CX, CY, R_MAIN, START_DEG, START_DEG + SWEEP_DEG);
  const innerGuideD = arcPath(CX, CY, R_INNER, START_DEG, START_DEG + SWEEP_DEG);

  const safeStart = tempToDeg(minTemp);
  const safeEnd = tempToDeg(maxTemp);
  const innerSafeD = arcPath(CX, CY, R_INNER, safeStart, safeEnd);

  const valDeg = tempToDeg(temperature);
  const fillD = arcPath(CX, CY, R_MAIN, START_DEG, Math.max(START_DEG + 2, valDeg));
  const thumb = polar(CX, CY, R_MAIN, valDeg);

  const innerRailColor = palette.isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 23, 42, 0.06)';

  const innerSafeColor = palette.isDark
    ? 'rgba(255, 255, 255, 0.28)'
    : 'rgba(15, 23, 42, 0.24)';

  return (
    <View style={styles.wrap}>
      <View style={styles.dialBox}>
        <Svg width={SIZE} height={SIZE}>
          <Defs>
            <LinearGradient id="dialArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={scheme.c1} />
              <Stop offset="100%" stopColor={scheme.c2} />
            </LinearGradient>
            <RadialGradient id="thumbHalo" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={scheme.c2} stopOpacity="0.4" />
              <Stop offset="100%" stopColor={scheme.c2} stopOpacity="0" />
            </RadialGradient>
          </Defs>

          <Path
            d={innerGuideD}
            stroke={innerRailColor}
            strokeWidth={1.5}
            strokeDasharray="2,4"
            fill="none"
          />
          <Path
            d={innerSafeD}
            stroke={innerSafeColor}
            strokeWidth={2.5}
            strokeLinecap="round"
            fill="none"
          />

          <Path
            d={trackD}
            stroke={palette.surfaceHigh}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          <Path
            d={fillD}
            stroke="url(#dialArcGrad)"
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
          />

          <Circle cx={thumb.x} cy={thumb.y} r={14} fill="url(#thumbHalo)" />
          <Circle
            cx={thumb.x}
            cy={thumb.y}
            r={6.5}
            fill="#FFFFFF"
            stroke={scheme.c2}
            strokeWidth={3}
          />
        </Svg>

        <View style={styles.center}>
          <Text style={[styles.stateLabel, { color: scheme.labelColor }]}>
            {scheme.word}
          </Text>

          <View style={styles.tempRow}>
            <Text style={[styles.tempVal, { color: palette.text }]}>
              {temperature.toFixed(1)}
            </Text>
            <Text style={[styles.tempUnit, { color: palette.textSec }]}>°</Text>
          </View>

          <Text style={[styles.rangeCaption, { color: palette.textMuted }]}>
            Ideal {minTemp.toFixed(0)}° – {maxTemp.toFixed(0)}°C
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  dialBox: {
    width: SIZE,
    height: SIZE - 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
  },
  stateLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    marginBottom: 2,
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  tempVal: {
    fontFamily: FONTS.medium,
    fontSize: 56,
    lineHeight: 62,
    letterSpacing: -1.5,
  },
  tempUnit: {
    fontFamily: FONTS.regular,
    fontSize: 30,
    marginTop: 4,
  },
  rangeCaption: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 3,
  },
});
