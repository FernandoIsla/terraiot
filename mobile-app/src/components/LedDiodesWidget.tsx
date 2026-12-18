import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { LedState } from '../types/habitat';
import { AppPalette } from '../theme/colors';

interface Props {
  ledState: LedState;
  palette: AppPalette;
}

export function LedDiodesWidget({ ledState, palette }: Props) {
  const dockBg = palette.isDark ? '#15171C' : '#EEF2F7';
  const dockStroke = palette.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const bezelFill = palette.isDark ? '#22262E' : '#DCE2EC';
  const offCore = palette.isDark ? '#2F3440' : '#C6CFDC';

  const leds = [
    { active: ledState.green, cx: 34, id: 'g', core: '#16A34A', glow: '#22C55E' },
    { active: ledState.blue, cx: 80, id: 'b', core: '#2563EB', glow: '#3B82F6' },
    { active: ledState.red, cx: 126, id: 'r', core: '#DC2626', glow: '#EF4444' },
  ];

  return (
    <View style={{ width: '100%', height: 28, justifyContent: 'center' }}>
      <Svg width="100%" height={28} viewBox="0 0 160 28">
        <Defs>
          {leds.map((l) => (
            <RadialGradient
              key={l.id}
              id={`glow_${l.id}`}
              cx="50%"
              cy="50%"
              rx="50%"
              ry="50%"
            >
              <Stop offset="0%" stopColor={l.glow} stopOpacity="0.55" />
              <Stop offset="100%" stopColor={l.glow} stopOpacity="0" />
            </RadialGradient>
          ))}
        </Defs>

        <Rect
          x={1}
          y={2}
          width={158}
          height={24}
          rx={12}
          fill={dockBg}
          stroke={dockStroke}
          strokeWidth={1}
        />

        {leds.map((l) => (
          <React.Fragment key={l.id}>

            {l.active && (
              <Circle cx={l.cx} cy={14} r={13} fill={`url(#glow_${l.id})`} />
            )}

            <Circle cx={l.cx} cy={14} r={6.8} fill={bezelFill} />

            <Circle
              cx={l.cx}
              cy={14}
              r={5}
              fill={l.active ? l.core : offCore}
            />

            {l.active && (
              <Circle
                cx={l.cx - 1.4}
                cy={12.6}
                r={1.5}
                fill="#FFFFFF"
                opacity={0.75}
              />
            )}
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
}
