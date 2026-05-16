export const SLIDESHOW_TEXT_ANCHORS = [
  'top_left',
  'top_center',
  'top_right',
  'middle_left',
  'middle_center',
  'middle_right',
  'bottom_left',
  'bottom_center',
  'bottom_right',
] as const;

export type SlideshowTextAnchor = (typeof SLIDESHOW_TEXT_ANCHORS)[number];
export type SlideshowTextAlign = 'left' | 'center' | 'right';

export type SlideshowTypographyPreset = {
  id: string;
  label: string;
  fontFamily: string;
  fontWeight: number;
  textColor: string;
  textStrokeColor: string;
  textStrokeWidth: number;
  letterSpacing: number;
  lineHeight: number;
  textAlign: SlideshowTextAlign;
  baseFontPx: number;
  minFontPx: number;
  maxLines: number;
  safeMarginX: number;
  safeMarginY: number;
  pillBackground: string;
  pillRadius: number;
  paddingX: number;
  paddingY: number;
  shadowColor: string;
  shadowBlur: number;
};

const PRESETS: Record<string, SlideshowTypographyPreset> = {
  ig_white_pill: {
    id: 'ig_white_pill',
    label: 'IG White Pill',
    fontFamily: '"Arial", "Helvetica", sans-serif',
    fontWeight: 800,
    textColor: '#0f172a',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    letterSpacing: 0,
    lineHeight: 1.16,
    textAlign: 'center',
    baseFontPx: 58,
    minFontPx: 24,
    maxLines: 4,
    safeMarginX: 0.06,
    safeMarginY: 0.06,
    pillBackground: '#ffffff',
    pillRadius: 22,
    paddingX: 30,
    paddingY: 20,
    shadowColor: 'rgba(0,0,0,0.20)',
    shadowBlur: 4,
  },
  ig_outline_bold: {
    id: 'ig_outline_bold',
    label: 'IG Outline Bold',
    fontFamily: '"Arial Black", "Arial", sans-serif',
    fontWeight: 900,
    textColor: '#ffffff',
    textStrokeColor: '#000000',
    textStrokeWidth: 4,
    letterSpacing: 0,
    lineHeight: 1.08,
    textAlign: 'center',
    baseFontPx: 62,
    minFontPx: 24,
    maxLines: 4,
    safeMarginX: 0.06,
    safeMarginY: 0.06,
    pillBackground: 'transparent',
    pillRadius: 0,
    paddingX: 20,
    paddingY: 14,
    shadowColor: 'rgba(0,0,0,0.42)',
    shadowBlur: 4,
  },
  ig_black_pill: {
    id: 'ig_black_pill',
    label: 'IG Black Pill',
    fontFamily: '"Arial", "Helvetica", sans-serif',
    fontWeight: 800,
    textColor: '#f8fafc',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    letterSpacing: 0,
    lineHeight: 1.15,
    textAlign: 'center',
    baseFontPx: 56,
    minFontPx: 23,
    maxLines: 4,
    safeMarginX: 0.06,
    safeMarginY: 0.06,
    pillBackground: 'rgba(2,6,23,0.76)',
    pillRadius: 20,
    paddingX: 30,
    paddingY: 18,
    shadowColor: 'rgba(0,0,0,0.30)',
    shadowBlur: 4,
  },
  ig_shadow_soft: {
    id: 'ig_shadow_soft',
    label: 'IG Soft Shadow',
    fontFamily: '"Arial", "Helvetica", sans-serif',
    fontWeight: 700,
    textColor: '#ffffff',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    letterSpacing: 0.3,
    lineHeight: 1.2,
    textAlign: 'center',
    baseFontPx: 54,
    minFontPx: 22,
    maxLines: 4,
    safeMarginX: 0.06,
    safeMarginY: 0.06,
    pillBackground: 'rgba(0,0,0,0.24)',
    pillRadius: 18,
    paddingX: 26,
    paddingY: 16,
    shadowColor: 'rgba(0,0,0,0.46)',
    shadowBlur: 6,
  },
  ig_story_caps: {
    id: 'ig_story_caps',
    label: 'IG Story Caps',
    fontFamily: '"Arial Black", "Arial", sans-serif',
    fontWeight: 900,
    textColor: '#ffffff',
    textStrokeColor: 'rgba(0,0,0,0.45)',
    textStrokeWidth: 2,
    letterSpacing: 1.1,
    lineHeight: 1.08,
    textAlign: 'center',
    baseFontPx: 52,
    minFontPx: 22,
    maxLines: 3,
    safeMarginX: 0.06,
    safeMarginY: 0.06,
    pillBackground: 'rgba(0,0,0,0.58)',
    pillRadius: 12,
    paddingX: 24,
    paddingY: 14,
    shadowColor: 'rgba(0,0,0,0.50)',
    shadowBlur: 5,
  },
};

export const SLIDESHOW_PRESET_OPTIONS = Object.values(PRESETS).map((preset) => ({
  id: preset.id,
  label: preset.label,
}));

export const DEFAULT_SLIDESHOW_PRESET_ID = 'ig_white_pill';

export function getSlideshowPreset(
  presetId?: string | null
): SlideshowTypographyPreset {
  const id = String(presetId || '').trim();
  return PRESETS[id] || PRESETS[DEFAULT_SLIDESHOW_PRESET_ID];
}

