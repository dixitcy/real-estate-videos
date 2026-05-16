import {
  CAROUSEL_DEFAULT_OPTIONS,
  compactText,
  normalizeCarouselTextOverlay,
} from '@/lib/carousel/shared.js';
import {
  DEFAULT_SLIDESHOW_PRESET_ID,
  getSlideshowPreset,
  SLIDESHOW_PRESET_OPTIONS,
} from '@/lib/slideshow/typographyPresets.ts';

export const SHOT_OVERLAY_SCHEMA_VERSION = 1;
export const SHOT_OVERLAY_RENDERER = 'fabric_client_v1';
export const SHOT_OVERLAY_LAYER_ID = 'main_overlay';
export const SHOT_OVERLAY_LAYER_KIND = 'raster_scene';
export const SHOT_OVERLAY_ENTER_TRANSITIONS = ['none', 'fade_in', 'slide_up', 'slide_left', 'pop_in'];
export const SHOT_OVERLAY_EXIT_TRANSITIONS = ['none', 'fade_out'];
export const SHOT_OVERLAY_TRANSITION_TYPES = ['none', 'fade_in', 'slide_up', 'slide_left', 'pop_in'];
export const SHOT_OVERLAY_DEFAULT_ENTER_DURATION_MS = 460;
export const SHOT_OVERLAY_DEFAULT_EXIT_DURATION_MS = 260;
const SHOT_OVERLAY_EXTRA_PRESET_OPTIONS = [
  { id: 'purple_highlight', label: 'Line Highlight' },
];

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function coerceTimestampMs(value) {
  if (value && typeof value?.toMillis === 'function') return value.toMillis();
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function alphaFromColor(value) {
  const raw = String(value || '').trim();
  if (!raw) return 1;
  const match = raw.match(/^rgba?\(([^)]+)\)$/i);
  if (!match) return 1;
  const parts = String(match[1] || '').split(',').map((part) => Number(part.trim()));
  const alpha = parts.length >= 4 ? parts[3] : 1;
  return clampNumber(alpha, 0, 1, 1);
}

export function getShotOverlayPresetOptions() {
  return [
    ...SLIDESHOW_PRESET_OPTIONS,
    ...SHOT_OVERLAY_EXTRA_PRESET_OPTIONS,
  ];
}

export function getShotOverlayDefaultPresetId() {
  return CAROUSEL_DEFAULT_OPTIONS?.presetId || DEFAULT_SLIDESHOW_PRESET_ID;
}

export function resolveShotOverlayCanvas(aspectRatio = '9:16') {
  const raw = String(aspectRatio || '9:16').trim();
  switch (raw) {
    case '16:9':
      return { width: 1920, height: 1080, aspectRatio: '16:9' };
    case '1:1':
      return { width: 1080, height: 1080, aspectRatio: '1:1' };
    case '9:16':
    default:
      return { width: 1080, height: 1920, aspectRatio: '9:16' };
  }
}

export function clampShotOverlayTransitionDurations(shotDurationMs) {
  const safeDurationMs = Math.max(0, Math.round(Number(shotDurationMs || 0)));
  if (!safeDurationMs) {
    return {
      enterDurationMs: SHOT_OVERLAY_DEFAULT_ENTER_DURATION_MS,
      exitDurationMs: SHOT_OVERLAY_DEFAULT_EXIT_DURATION_MS,
    };
  }

  const maxCombined = Math.max(160, Math.floor(safeDurationMs / 2));
  let enterDurationMs = Math.min(SHOT_OVERLAY_DEFAULT_ENTER_DURATION_MS, maxCombined);
  let exitDurationMs = Math.min(SHOT_OVERLAY_DEFAULT_EXIT_DURATION_MS, maxCombined);
  const combined = enterDurationMs + exitDurationMs;
  if (combined > maxCombined) {
    const scale = maxCombined / Math.max(1, combined);
    enterDurationMs = Math.max(80, Math.round(enterDurationMs * scale));
    exitDurationMs = Math.max(80, Math.round(exitDurationMs * scale));
  }
  return { enterDurationMs, exitDurationMs };
}

export function normalizeShotOverlayTransitionType(value) {
  const raw = String(value || '').trim().toLowerCase();
  return SHOT_OVERLAY_TRANSITION_TYPES.includes(raw) ? raw : 'fade_in';
}

export function buildShotOverlayTransition(type = 'fade_in', shotDurationMs = 0) {
  const normalizedType = normalizeShotOverlayTransitionType(type);
  const { enterDurationMs, exitDurationMs } = clampShotOverlayTransitionDurations(shotDurationMs);
  if (normalizedType === 'none') {
    return {
      enter: { type: 'none', durationMs: 0 },
      exit: { type: 'none', durationMs: 0 },
    };
  }
  return {
    enter: { type: normalizedType, durationMs: enterDurationMs },
    exit: { type: 'fade_out', durationMs: exitDurationMs },
  };
}

export function inferShotOverlayTransitionType(scene = null) {
  const enterType = String(scene?.layers?.[0]?.transition?.enter?.type || '').trim().toLowerCase();
  if (!SHOT_OVERLAY_TRANSITION_TYPES.includes(enterType)) return 'fade_in';
  return enterType;
}

export function applyPresetToShotOverlayText(input = {}, presetId = null, slide = {}) {
  const requestedPresetId = compactText(presetId || getShotOverlayDefaultPresetId(), 80) || getShotOverlayDefaultPresetId();
  if (requestedPresetId === 'purple_highlight') {
    return normalizeCarouselTextOverlay({
      ...input,
      color: '#ffffff',
      backgroundColor: 'transparent',
      borderRadius: 0,
      presetId: requestedPresetId,
      decorationMode: 'line_highlight',
      decorationPreset: 'purple_highlight',
      decorationColor: '#a100d6',
      decorationOpacity: 1,
      decorationRadius: 0.005,
      decorationPaddingX: 0.022,
      decorationPaddingY: 0.006,
    }, slide, requestedPresetId);
  }

  const preset = getSlideshowPreset(requestedPresetId);
  const decorationMode = String(preset?.pillBackground || '').trim() && String(preset?.pillBackground || '').trim().toLowerCase() !== 'transparent'
    ? 'block_pill'
    : 'none';

  return normalizeCarouselTextOverlay({
    ...input,
    fontFamily: preset.fontFamily,
    fontWeight: preset.fontWeight,
    fontStyle: 'normal',
    color: preset.textColor,
    textStrokeColor: preset.textStrokeColor,
    textStrokeWidth: preset.textStrokeWidth,
    letterSpacing: preset.letterSpacing,
    lineHeight: preset.lineHeight,
    textAlign: preset.textAlign,
    fontSize: clampNumber((preset.baseFontPx || 58) / 1080, 0.022, 0.12, 0.052),
    paddingX: clampNumber((preset.paddingX || 30) / 1080, 0, 0.12, 0.035),
    paddingY: clampNumber((preset.paddingY || 20) / 1920, 0, 0.08, 0.018),
    shadowColor: preset.shadowColor,
    shadowBlur: preset.shadowBlur,
    backgroundColor: preset.pillBackground,
    borderRadius: clampNumber((preset.pillRadius || 0) / 1080, 0, 0.12, 0.04),
    presetId: requestedPresetId,
    decorationMode,
    decorationPreset: decorationMode === 'block_pill'
      ? (String(preset.id || '').includes('black') ? 'black_pill' : 'white_pill')
      : 'none',
    decorationColor: preset.pillBackground || 'transparent',
    decorationOpacity: alphaFromColor(preset.pillBackground),
    decorationRadius: clampNumber((preset.pillRadius || 0) / 1080, 0, 0.12, 0.04),
    decorationPaddingX: clampNumber((preset.paddingX || 30) / 1080, 0, 0.12, 0.035),
    decorationPaddingY: clampNumber((preset.paddingY || 20) / 1920, 0, 0.08, 0.018),
  }, slide, requestedPresetId);
}

export function buildShotOverlayTextDraft({
  text = '',
  presetId = null,
  aspectRatio = '9:16',
} = {}) {
  const canvas = resolveShotOverlayCanvas(aspectRatio);
  const requestedPresetId = compactText(presetId || getShotOverlayDefaultPresetId(), 80) || getShotOverlayDefaultPresetId();
  const basePresetId = requestedPresetId === 'purple_highlight'
    ? getShotOverlayDefaultPresetId()
    : requestedPresetId;
  const preset = getSlideshowPreset(basePresetId);
  const base = normalizeCarouselTextOverlay({
    text,
    presetId: requestedPresetId,
  }, {}, requestedPresetId);
  const defaultsByAspect = canvas.aspectRatio === '16:9'
    ? { w: 0.42, h: 0.1, y: 0.82, fontSize: 0.032, anchor: 'bottom_center' }
    : canvas.aspectRatio === '1:1'
      ? { w: 0.64, h: 0.11, y: 0.81, fontSize: 0.038, anchor: 'bottom_center' }
      : { w: 0.58, h: 0.1, y: 0.82, fontSize: 0.036, anchor: 'bottom_center' };
  const centeredDefaults = {
    ...defaultsByAspect,
    x: Math.max(0, (1 - defaultsByAspect.w) / 2),
  };
  return applyPresetToShotOverlayText({
    ...base,
    text,
    ...centeredDefaults,
  }, requestedPresetId);
}

export function buildDefaultShotOverlayScene({
  textOverlayCopy = '',
  aspectRatio = '9:16',
  shotDurationMs = 0,
  presetId = null,
} = {}) {
  const canvas = resolveShotOverlayCanvas(aspectRatio);
  const effectivePresetId = compactText(presetId || getShotOverlayDefaultPresetId(), 80) || getShotOverlayDefaultPresetId();
  const transition = buildShotOverlayTransition('fade_in', shotDurationMs);
  return {
    version: SHOT_OVERLAY_SCHEMA_VERSION,
    renderer: SHOT_OVERLAY_RENDERER,
    canvas,
    scene: {
      presetId: effectivePresetId,
      fabricScene: null,
      updatedAt: null,
    },
    layers: [
      {
        id: SHOT_OVERLAY_LAYER_ID,
        kind: SHOT_OVERLAY_LAYER_KIND,
        enabled: true,
        asset: {
          imageUrl: null,
          mimeType: 'image/png',
          width: canvas.width,
          height: canvas.height,
        },
        timing: {
          startMs: 0,
          endMs: Math.max(0, Math.round(Number(shotDurationMs || 0))),
        },
        transition,
        transform: {
          x: 0,
          y: 0,
          width: canvas.width,
          height: canvas.height,
          opacity: 1,
        },
        editableMeta: {
          textOverlayCopy: compactText(textOverlayCopy || '', 240) || null,
        },
      },
    ],
  };
}

export function getPrimaryShotOverlayLayer(scene = null) {
  const layers = Array.isArray(scene?.layers) ? scene.layers : [];
  return layers.find((layer) => String(layer?.id || '') === SHOT_OVERLAY_LAYER_ID) || layers[0] || null;
}

export function hasRenderableShotOverlay(scene = null) {
  const layer = getPrimaryShotOverlayLayer(scene);
  return !!(
    scene
    && layer
    && layer.enabled !== false
    && String(layer?.asset?.imageUrl || '').trim()
  );
}

export function buildShotOverlaySceneFromEditor({
  previousScene = null,
  fabricScene = null,
  presetId = null,
  aspectRatio = '9:16',
  textOverlayCopy = '',
  transitionType = 'fade_in',
  shotDurationMs = 0,
  asset = null,
} = {}) {
  const base = previousScene && typeof previousScene === 'object'
    ? previousScene
    : buildDefaultShotOverlayScene({ textOverlayCopy, aspectRatio, shotDurationMs, presetId });
  const canvas = resolveShotOverlayCanvas(base?.canvas?.aspectRatio || aspectRatio);
  const nextLayer = {
    ...(getPrimaryShotOverlayLayer(base) || {}),
    id: SHOT_OVERLAY_LAYER_ID,
    kind: SHOT_OVERLAY_LAYER_KIND,
    enabled: true,
    asset: {
      imageUrl: compactText(asset?.imageUrl || base?.layers?.[0]?.asset?.imageUrl || '', 2000) || null,
      mimeType: 'image/png',
      width: Number(asset?.width || base?.layers?.[0]?.asset?.width || canvas.width) || canvas.width,
      height: Number(asset?.height || base?.layers?.[0]?.asset?.height || canvas.height) || canvas.height,
    },
    timing: {
      startMs: 0,
      endMs: Math.max(0, Math.round(Number(base?.layers?.[0]?.timing?.endMs || shotDurationMs || 0))),
    },
    transition: buildShotOverlayTransition(transitionType || inferShotOverlayTransitionType(base), shotDurationMs || base?.layers?.[0]?.timing?.endMs || 0),
    transform: {
      x: 0,
      y: 0,
      width: canvas.width,
      height: canvas.height,
      opacity: 1,
    },
    editableMeta: {
      textOverlayCopy: compactText(textOverlayCopy || base?.layers?.[0]?.editableMeta?.textOverlayCopy || '', 240) || null,
    },
  };
  return {
    version: SHOT_OVERLAY_SCHEMA_VERSION,
    renderer: SHOT_OVERLAY_RENDERER,
    canvas,
    scene: {
      presetId: compactText(presetId || base?.scene?.presetId || getShotOverlayDefaultPresetId(), 80) || getShotOverlayDefaultPresetId(),
      fabricScene: fabricScene && typeof fabricScene === 'object' ? fabricScene : (base?.scene?.fabricScene || null),
      updatedAt: Date.now(),
    },
    layers: [nextLayer],
  };
}

export function buildShotOverlayEditorDraft(shot = {}, aspectRatio = '9:16') {
  const scene = shot?.overlayScene && typeof shot.overlayScene === 'object'
    ? shot.overlayScene
    : buildDefaultShotOverlayScene({
        textOverlayCopy: shot?.plan?.textOverlayCopy || '',
        aspectRatio,
        shotDurationMs: Math.max(0, Math.round((Number(shot?.endSec || 0) - Number(shot?.startSec || 0)) * 1000)),
      });
  const layer = getPrimaryShotOverlayLayer(scene);
  return {
    scene,
    presetId: compactText(scene?.scene?.presetId || getShotOverlayDefaultPresetId(), 80) || getShotOverlayDefaultPresetId(),
    transitionType: inferShotOverlayTransitionType(scene),
    textOverlay: buildShotOverlayTextDraft({
      text: layer?.editableMeta?.textOverlayCopy || shot?.plan?.textOverlayCopy || '',
      presetId: scene?.scene?.presetId || getShotOverlayDefaultPresetId(),
      aspectRatio: scene?.canvas?.aspectRatio || aspectRatio,
    }),
  };
}

export function getShotOverlayUpdatedAtMs(shot = null) {
  return coerceTimestampMs(shot?.overlayScene?.scene?.updatedAt);
}
