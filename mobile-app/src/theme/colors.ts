export const FONTS = {
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',
  semibold: 'Outfit_600SemiBold',
  bold: 'Outfit_700Bold',
};

export interface AppPalette {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceHigh: string;
  divider: string;

  text: string;
  textSec: string;
  textMuted: string;

  pillPrimaryBg: string;
  pillPrimaryText: string;

  ok: string;
  okContainer: string;
  okOnContainer: string;

  aqua: string;

  heat: string;
  heatContainer: string;
  heatOnContainer: string;

  cold: string;
  coldContainer: string;
  coldOnContainer: string;

  warn: string;
  warnContainer: string;
  warnOnContainer: string;
}

export const DARK_PALETTE: AppPalette = {
  isDark: true,
  bg: '#111318',
  surface: '#1D2026',
  surfaceHigh: '#282C34',
  divider: 'rgba(255, 255, 255, 0.06)',

  text: '#E3E5EA',
  textSec: '#A0A6B2',
  textMuted: '#6E7482',

  pillPrimaryBg: '#A8C7FA',
  pillPrimaryText: '#062E6F',

  ok: '#6DD58C',
  okContainer: '#172D21',
  okOnContainer: '#C4EED0',

  aqua: '#78D9EC',

  heat: '#F28B82',
  heatContainer: '#3B1A1A',
  heatOnContainer: '#F9DEDC',

  cold: '#8AB4F8',
  coldContainer: '#172942',
  coldOnContainer: '#D3E3FD',

  warn: '#FDD663',
  warnContainer: '#362B12',
  warnOnContainer: '#FEF0C7',
};

export const LIGHT_PALETTE: AppPalette = {
  isDark: false,
  bg: '#EFF3F8',
  surface: '#FFFFFF',
  surfaceHigh: '#E7ECF4',
  divider: '#E8EDF5',

  text: '#1B1C1F',
  textSec: '#575C66',
  textMuted: '#858B97',

  pillPrimaryBg: '#0B57D0',
  pillPrimaryText: '#FFFFFF',

  ok: '#1E8E3E',
  okContainer: '#DCF3E3',
  okOnContainer: '#0D3B19',

  aqua: '#008394',

  heat: '#D93025',
  heatContainer: '#FCE8E6',
  heatOnContainer: '#5C110C',

  cold: '#1A73E8',
  coldContainer: '#E8F0FE',
  coldOnContainer: '#08306B',

  warn: '#E37400',
  warnContainer: '#FEF3E0',
  warnOnContainer: '#4E2600',
};
