export const CAROUSEL_SCHEMA_VERSION = 1;
export const CAROUSEL_VIDEO_KIND = 'promo_slideshow';

export const CAROUSEL_MODES = ['informative', 'story', 'product_shoot'];
export const CAROUSEL_REFERENCE_MODES = ['auto', 'on', 'off'];
export const CAROUSEL_FINAL_SLIDE_COUNT = 6;
export const CAROUSEL_HOOK_OPTION_COUNT = 3;
export const CAROUSEL_GRID_TYPE = '3x3';
export const CAROUSEL_SUPPORTED_SLIDE_COUNTS = [CAROUSEL_FINAL_SLIDE_COUNT];
export const CAROUSEL_MANUAL_UPLOAD_SOURCE = 'manual_upload';

export const CAROUSEL_DEFAULT_OPTIONS = {
  renderText: true,
  referenceMode: 'auto',
  enhanceSlides: true,
  draftTypographyInGrid: false,
  presetId: 'ig_white_pill',
};

export const CAROUSEL_TEXT_ANCHORS = [
  'top_left',
  'top_center',
  'top_right',
  'middle_left',
  'middle_center',
  'middle_right',
  'bottom_left',
  'bottom_center',
  'bottom_right',
];

export const CAROUSEL_TEXT_ALIGNMENTS = ['left', 'center', 'right'];
export const CAROUSEL_FONT_STYLES = ['normal', 'italic'];
export const CAROUSEL_TEXT_DECORATION_MODES = ['none', 'block_pill', 'line_highlight'];
export const CAROUSEL_TEXT_DECORATION_PRESETS = {
  none: { mode: 'none', color: 'transparent', opacity: 1, radius: 0, paddingX: 0.035, paddingY: 0.016 },
  white_pill: { mode: 'block_pill', color: '#ffffff', opacity: 1, radius: 0.019, paddingX: 0.039, paddingY: 0.016 },
  black_pill: { mode: 'block_pill', color: '#111111', opacity: 0.92, radius: 0.019, paddingX: 0.039, paddingY: 0.016 },
  purple_highlight: { mode: 'line_highlight', color: '#a100d6', opacity: 1, radius: 0.005, paddingX: 0.022, paddingY: 0.006 },
};

export const CAROUSEL_TEXT_OVERLAY_DEFAULT = {
  enabled: true,
  text: '',
  x: 0.08,
  y: 0.08,
  w: 0.84,
  h: 0.18,
  fontFamily: '"Arial", "Helvetica", sans-serif',
  fontWeight: 800,
  fontStyle: 'normal',
  color: '#0f172a',
  backgroundColor: '#ffffff',
  borderRadius: 0.04,
  textAlign: 'center',
  fontSize: 0.052,
  letterSpacing: 0,
  lineHeight: 1.16,
  paddingX: 0.035,
  paddingY: 0.018,
  angle: 0,
  textStrokeColor: 'transparent',
  textStrokeWidth: 0,
  shadowColor: 'rgba(0,0,0,0.20)',
  shadowBlur: 4,
  presetId: 'ig_white_pill',
  decorationMode: 'none',
  decorationPreset: 'none',
  decorationColor: '#ffffff',
  decorationOpacity: 1,
  decorationRadius: 0.035,
  decorationPaddingX: 0.035,
  decorationPaddingY: 0.016,
};

export const CAROUSEL_FABRIC_SCENE_MAX_CHARS = 120_000;

const FONT_WEIGHT_OPTIONS = [300, 400, 500, 600, 700, 800, 900];

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeCssToken(value, fallback, max = 140) {
  const raw = compactText(value || '', max);
  if (!raw) return fallback;
  if (/^[#a-zA-Z0-9"',().%/\s-]+$/.test(raw)) return raw;
  return fallback;
}

function normalizeFontWeight(value, fallback = CAROUSEL_TEXT_OVERLAY_DEFAULT.fontWeight) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return FONT_WEIGHT_OPTIONS.includes(n) ? n : fallback;
}

export function defaultOverlayBoxForAnchor(anchor = 'top_center') {
  const normalized = normalizeTextAnchor(anchor, 'top_center');
  const [vertical, horizontal] = normalized.split('_');
  const box = {
    x: 0.08,
    y: 0.08,
    w: 0.84,
    h: 0.18,
  };
  if (horizontal === 'left') {
    box.x = 0.07;
    box.w = 0.72;
  } else if (horizontal === 'right') {
    box.x = 0.21;
    box.w = 0.72;
  }
  if (vertical === 'middle') {
    box.y = 0.41;
  } else if (vertical === 'bottom') {
    box.y = 0.75;
  }
  return box;
}

export function normalizeCarouselTextOverlay(input = {}, slide = {}, fallbackPresetId = 'ig_white_pill') {
  const source = input && typeof input === 'object' ? input : {};
  const text = multilineText(
    source.text
    || source.copy
    || slide?.copy
    || slide?.text
    || '',
    260
  );
  const anchor = normalizeTextAnchor(source.anchor || source.textAnchor || slide?.textAnchor, Number(slide?.index) === 0 ? 'top_center' : 'bottom_center');
  const anchorBox = defaultOverlayBoxForAnchor(anchor);
  const w = clampNumber(source.w ?? source.width, 0.16, 0.96, anchorBox.w);
  const h = clampNumber(source.h ?? source.height, 0.06, 0.42, anchorBox.h);
  const x = clampNumber(source.x, 0, 1 - w, anchorBox.x);
  const y = clampNumber(source.y, 0, 1 - h, anchorBox.y);
  const textAlign = CAROUSEL_TEXT_ALIGNMENTS.includes(String(source.textAlign || '').toLowerCase())
    ? String(source.textAlign).toLowerCase()
    : CAROUSEL_TEXT_OVERLAY_DEFAULT.textAlign;
  const fontStyle = CAROUSEL_FONT_STYLES.includes(String(source.fontStyle || '').toLowerCase())
    ? String(source.fontStyle).toLowerCase()
    : CAROUSEL_TEXT_OVERLAY_DEFAULT.fontStyle;
  const rawDecorationPreset = compactText(source.decorationPreset || CAROUSEL_TEXT_OVERLAY_DEFAULT.decorationPreset, 80);
  const decorationPreset = CAROUSEL_TEXT_DECORATION_PRESETS[rawDecorationPreset]
    ? rawDecorationPreset
    : CAROUSEL_TEXT_OVERLAY_DEFAULT.decorationPreset;
  const presetDefaults = CAROUSEL_TEXT_DECORATION_PRESETS[decorationPreset] || CAROUSEL_TEXT_DECORATION_PRESETS.none;
  const decorationMode = CAROUSEL_TEXT_DECORATION_MODES.includes(String(source.decorationMode || '').toLowerCase())
    ? String(source.decorationMode).toLowerCase()
    : presetDefaults.mode;
  return {
    ...CAROUSEL_TEXT_OVERLAY_DEFAULT,
    enabled: source.enabled !== false,
    text,
    x,
    y,
    w,
    h,
    fontFamily: normalizeCssToken(source.fontFamily, CAROUSEL_TEXT_OVERLAY_DEFAULT.fontFamily),
    fontWeight: normalizeFontWeight(source.fontWeight),
    fontStyle,
    color: normalizeCssToken(source.color || source.textColor, CAROUSEL_TEXT_OVERLAY_DEFAULT.color, 80),
    backgroundColor: normalizeCssToken(source.backgroundColor || source.pillBackground, CAROUSEL_TEXT_OVERLAY_DEFAULT.backgroundColor, 90),
    borderRadius: clampNumber(source.borderRadius, 0, 0.12, CAROUSEL_TEXT_OVERLAY_DEFAULT.borderRadius),
    textAlign,
    fontSize: clampNumber(source.fontSize, 0.022, 0.12, CAROUSEL_TEXT_OVERLAY_DEFAULT.fontSize),
    letterSpacing: clampNumber(source.letterSpacing, 0, 3, CAROUSEL_TEXT_OVERLAY_DEFAULT.letterSpacing),
    lineHeight: clampNumber(source.lineHeight, 0.9, 1.6, CAROUSEL_TEXT_OVERLAY_DEFAULT.lineHeight),
    paddingX: clampNumber(source.paddingX, 0, 0.12, CAROUSEL_TEXT_OVERLAY_DEFAULT.paddingX),
    paddingY: clampNumber(source.paddingY, 0, 0.08, CAROUSEL_TEXT_OVERLAY_DEFAULT.paddingY),
    angle: clampNumber(source.angle, -180, 180, CAROUSEL_TEXT_OVERLAY_DEFAULT.angle),
    textStrokeColor: normalizeCssToken(source.textStrokeColor, CAROUSEL_TEXT_OVERLAY_DEFAULT.textStrokeColor, 90),
    textStrokeWidth: clampNumber(source.textStrokeWidth, 0, 8, CAROUSEL_TEXT_OVERLAY_DEFAULT.textStrokeWidth),
    shadowColor: normalizeCssToken(source.shadowColor, CAROUSEL_TEXT_OVERLAY_DEFAULT.shadowColor, 90),
    shadowBlur: clampNumber(source.shadowBlur, 0, 18, CAROUSEL_TEXT_OVERLAY_DEFAULT.shadowBlur),
    presetId: compactText(source.presetId || fallbackPresetId || CAROUSEL_TEXT_OVERLAY_DEFAULT.presetId, 80),
    decorationMode,
    decorationPreset,
    decorationColor: normalizeCssToken(source.decorationColor || source.backgroundColor || presetDefaults.color, CAROUSEL_TEXT_OVERLAY_DEFAULT.decorationColor, 90),
    decorationOpacity: clampNumber(source.decorationOpacity, 0, 1, presetDefaults.opacity),
    decorationRadius: clampNumber(source.decorationRadius, 0, 0.12, presetDefaults.radius),
    decorationPaddingX: clampNumber(source.decorationPaddingX, 0, 0.12, presetDefaults.paddingX),
    decorationPaddingY: clampNumber(source.decorationPaddingY, 0, 0.08, presetDefaults.paddingY),
    anchor,
  };
}

export function sanitizeCarouselFabricScene(input = null, options = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  let serialized = '';
  try {
    serialized = JSON.stringify(input);
  } catch {
    const error = new Error('Fabric scene must be JSON serializable');
    error.status = 400;
    throw error;
  }

  if (serialized.length > CAROUSEL_FABRIC_SCENE_MAX_CHARS) {
    const error = new Error(`Fabric scene is too large. Max ${CAROUSEL_FABRIC_SCENE_MAX_CHARS} characters.`);
    error.status = 400;
    throw error;
  }
  if (/data:image\/[^;]+;base64,/i.test(serialized)) {
    const error = new Error('Fabric scene cannot include embedded base64 image data. Store image URLs only.');
    error.status = 400;
    throw error;
  }

  const scene = JSON.parse(serialized);
  if (!scene?.fabricJson || typeof scene.fabricJson !== 'object' || Array.isArray(scene.fabricJson)) {
    const error = new Error('Fabric scene must include fabricJson.');
    error.status = 400;
    throw error;
  }

  return {
    ...scene,
    schemaVersion: Number(scene.schemaVersion || 1),
    updatedAtMs: Number(options.updatedAtMs || Date.now()),
  };
}

export function compactText(value, max = 0) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return max > 0 ? text.slice(0, max) : text;
}

export function carouselCorsImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || /^(data|blob):/i.test(raw)) return raw;
  if (!/^https?:\/\//i.test(raw)) return raw;
  if (/[?&](X-Amz-Signature|Signature)=/i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has('hotreel_cors')) {
      url.searchParams.set('hotreel_cors', '1');
    }
    return url.toString();
  } catch {
    return `${raw}${raw.includes('?') ? '&' : '?'}hotreel_cors=1`;
  }
}

export function multilineText(value, max = 0) {
  const text = String(value || '').replace(/\r\n/g, '\n').trim();
  return max > 0 ? text.slice(0, max) : text;
}

export function normalizeCarouselMode(value) {
  const raw = String(value || '').trim().toLowerCase();
  return CAROUSEL_MODES.includes(raw) ? raw : 'informative';
}

export function normalizeReferenceMode(value) {
  const raw = String(value || '').trim().toLowerCase();
  return CAROUSEL_REFERENCE_MODES.includes(raw) ? raw : 'auto';
}

export function normalizeTextAnchor(value, fallback = 'bottom_center') {
  const raw = String(value || '').trim().toLowerCase();
  return CAROUSEL_TEXT_ANCHORS.includes(raw) ? raw : fallback;
}

export function normalizeSlideCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return CAROUSEL_FINAL_SLIDE_COUNT;
  let best = CAROUSEL_FINAL_SLIDE_COUNT;
  let bestDistance = Infinity;
  for (const candidate of CAROUSEL_SUPPORTED_SLIDE_COUNTS) {
    const distance = Math.abs(candidate - n);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

export function gridForSlideCount(slideCount) {
  const count = normalizeSlideCount(slideCount);
  return {
    rows: 3,
    cols: 3,
    gridType: CAROUSEL_GRID_TYPE,
    slideCount: count,
    hookOptionCount: CAROUSEL_HOOK_OPTION_COUNT,
    tileCount: count + CAROUSEL_HOOK_OPTION_COUNT,
  };
}

export function normalizeCarouselOptions(input = {}) {
  const options = input && typeof input === 'object' ? input : {};
  const next = {
    ...CAROUSEL_DEFAULT_OPTIONS,
    renderText: typeof options.renderText === 'boolean' ? options.renderText : CAROUSEL_DEFAULT_OPTIONS.renderText,
    referenceMode: normalizeReferenceMode(options.referenceMode || CAROUSEL_DEFAULT_OPTIONS.referenceMode),
    enhanceSlides: typeof options.enhanceSlides === 'boolean' ? options.enhanceSlides : CAROUSEL_DEFAULT_OPTIONS.enhanceSlides,
    draftTypographyInGrid: typeof options.draftTypographyInGrid === 'boolean'
      ? options.draftTypographyInGrid
      : CAROUSEL_DEFAULT_OPTIONS.draftTypographyInGrid,
    presetId: compactText(options.presetId || CAROUSEL_DEFAULT_OPTIONS.presetId, 80),
  };
  if (next.draftTypographyInGrid) next.enhanceSlides = true;
  return next;
}

export function normalizeProductImages(project = {}) {
  const items = Array.isArray(project?.productImages)
    ? project.productImages.filter((item) => item && typeof item === 'object' && typeof item.url === 'string' && item.url)
    : [];
  if (!items.length && project?.productImageUrl) {
    items.push({ url: project.productImageUrl, assetId: project?.productImageAssetId });
  }
  return items.slice(0, 3);
}

export function getProductLabel(project = {}) {
  const analysis = project?.productAnalysis || {};
  if (analysis?.genericName) return compactText(analysis.genericName, 120);
  if (analysis?.subcategory) return compactText(analysis.subcategory, 120);
  if (Array.isArray(analysis?.categories) && analysis.categories.length) {
    return compactText(analysis.categories[0], 120);
  }
  return 'the product';
}

function normalizeReferencePlan(raw = {}, mode = 'informative') {
  const source = raw && typeof raw === 'object' ? raw : {};
  const useCreativeReferences = typeof source.useCreativeReferences === 'boolean'
    ? source.useCreativeReferences
    : normalizeCarouselMode(mode) === 'story';
  return {
    useCreativeReferences,
    product: true,
    visualStyle: source.visualStyle !== false,
    environment: !!source.environment,
    character: !!source.character,
    notes: compactText(source.notes || '', 500),
  };
}

export function resolveReferenceModeEnabled({ referenceMode = 'auto', mode = 'informative', referencePlan = {} } = {}) {
  const normalized = normalizeReferenceMode(referenceMode);
  if (normalized === 'on') return true;
  if (normalized === 'off') return false;
  const plan = normalizeReferencePlan(referencePlan, mode);
  return !!plan.useCreativeReferences || normalizeCarouselMode(mode) === 'story';
}

export function normalizeCarouselConcept(raw = {}, index = 0) {
  const mode = normalizeCarouselMode(raw?.mode || raw?.primaryMode || raw?.selectedMode);
  const slideCount = normalizeSlideCount(
    raw?.slideCount
    || raw?.slide_count
    || raw?.slideCountHint
    || (Array.isArray(raw?.slides) ? raw.slides.length : 6)
  );
  const rawSlides = Array.isArray(raw?.slides)
    ? raw.slides
    : (Array.isArray(raw?.slideOutline) ? raw.slideOutline : (Array.isArray(raw?.slide_outline) ? raw.slide_outline : []));
  const normalizeSlide = (sourceItem = {}, idx = 0, fallbackRole = `slide_${idx + 1}`, fallbackCopy = `Slide ${idx + 1}`, fallbackIdPrefix = 'slide') => {
    const item = sourceItem || {};
    const role = idx === 0 && fallbackRole === 'hook' ? 'hook' : compactText(item?.role || fallbackRole, 40);
    const copy = item?.copy
      || item?.overlayCopy
      || item?.overlay_copy
      || item?.onScreenText
      || item?.on_screen_text
      || item?.caption
      || item?.text;
    const visualIdea = item?.visualIdea
      || item?.visual_idea
      || item?.visual
      || item?.imageIdea
      || item?.image_idea;
    const panelPrompt = item?.panelPrompt
      || item?.panel_prompt
      || item?.generationPrompt
      || item?.generation_prompt
      || visualIdea;
    const enhancePrompt = item?.enhancePrompt
      || item?.enhancementPrompt
      || item?.enhance_prompt
      || item?.enhancement_prompt;
    return {
      id: compactText(item?.id || item?.slideId || item?.slide_id || `${fallbackIdPrefix}_${Number(item?.slideNumber || idx + 1)}`, 80),
      index: idx,
      role,
      copy: compactText(copy || fallbackCopy, 180),
      visualIdea: compactText(visualIdea || '', 400),
      panelPrompt: multilineText(panelPrompt || '', 900),
      enhancePrompt: multilineText(enhancePrompt || '', 900),
      textAnchor: normalizeTextAnchor(item?.textAnchor || item?.text_anchor || item?.anchor, idx === 0 ? 'top_center' : 'bottom_center'),
      productVisibility: compactText(item?.productVisibility || item?.product_visibility || 'support', 40),
      creativeTags: item?.creativeTags && typeof item.creativeTags === 'object' ? item.creativeTags : null,
    };
  };
  const slides = Array.from({ length: slideCount }).map((_, idx) => {
    const item = rawSlides[idx] || {};
    return normalizeSlide(
      item,
      idx,
      idx === 0 ? 'hook' : compactText(item?.role || `slide_${idx + 1}`, 40),
      idx === 0 ? compactText(raw?.hook || 'Save this for later', 120) : `Slide ${idx + 1}`,
      'slide'
    );
  });
  const rawHookOptions = Array.isArray(raw?.hookOptions)
    ? raw.hookOptions
    : (Array.isArray(raw?.hook_options) ? raw.hook_options : []);
  const hookOptions = Array.from({ length: CAROUSEL_HOOK_OPTION_COUNT }).map((_, idx) => {
    const item = rawHookOptions[idx] || {};
    return normalizeSlide(
      item,
      idx,
      `alternate_hook_${idx + 1}`,
      compactText(item?.copy || item?.overlayCopy || item?.text || raw?.hook || `Alternate hook ${idx + 1}`, 180),
      'hook_option'
    );
  });
  return {
    id: compactText(raw?.id || raw?.conceptId || raw?.concept_id || `concept_${index + 1}`, 80),
    title: compactText(raw?.title || `Carousel concept ${index + 1}`, 120),
    mode,
    format: compactText(raw?.format || '', 80),
    audience: compactText(raw?.audience || raw?.targetAudience || raw?.target_audience || '', 160),
    hook: compactText(raw?.hook || slides[0]?.copy || '', 180),
    promise: compactText(raw?.promise || raw?.angle || '', 300),
    slideCount,
    visualDirection: multilineText(raw?.visualDirection || raw?.visual_direction || '', 800),
    globalVisualDirection: raw?.globalVisualDirection && typeof raw.globalVisualDirection === 'object'
      ? raw.globalVisualDirection
      : {
          accountStyle: compactText(raw?.accountStyle || raw?.account_style || 'faceless social-native carousel', 180),
          audience: compactText(raw?.audience || '', 160),
          visualWorld: compactText(raw?.visualDirection || raw?.visual_direction || '', 280),
          colorGrade: compactText(raw?.colorGrade || raw?.color_grade || '', 160),
          cameraLanguage: compactText(raw?.cameraLanguage || raw?.camera_language || '', 220),
    },
    referencePlan: normalizeReferencePlan(raw?.referencePlan || raw?.referenceNeeds || {}, mode),
    slides,
    hookOptions,
  };
}

export function normalizeCarouselPlan(raw = {}) {
  const concept = normalizeCarouselConcept(raw, 0);
  return {
    id: compactText(raw?.id || concept.id || 'selected_carousel', 80),
    title: compactText(raw?.title || concept.title || 'Carousel', 120),
    mode: concept.mode,
    format: concept.format,
    audience: concept.audience,
    slideCount: concept.slideCount,
    globalVisualDirection: concept.globalVisualDirection,
    visualDirection: concept.visualDirection,
    referencePlan: concept.referencePlan,
    slides: concept.slides.map((slide, index) => ({
      ...slide,
      id: compactText(slide?.id || `slide_${index + 1}`, 80),
      index,
      role: index === 0 ? 'hook' : compactText(slide?.role || `slide_${index + 1}`, 40),
    })),
    hookOptions: (Array.isArray(concept.hookOptions) ? concept.hookOptions : []).slice(0, CAROUSEL_HOOK_OPTION_COUNT).map((slide, index) => ({
      ...slide,
      id: compactText(slide?.id || `hook_option_${index + 1}`, 80),
      index,
      role: compactText(slide?.role || `alternate_hook_${index + 1}`, 40),
    })),
  };
}

export function normalizeCarouselState(raw = {}) {
  const state = raw && typeof raw === 'object' ? raw : {};
  const options = normalizeCarouselOptions(state?.options || {});
  const plan = state?.plan && typeof state.plan === 'object' ? normalizeCarouselPlan(state.plan) : null;
  return {
    ...state,
    schemaVersion: CAROUSEL_SCHEMA_VERSION,
    status: compactText(state?.status || 'idle', 80),
    mode: normalizeCarouselMode(state?.mode || plan?.mode),
    generationStrategy: 'grid_first',
    textStrategy: options.renderText ? 'simple_rendered_text' : 'no_text',
    options,
    plan,
    slides: Array.isArray(state?.slides) ? state.slides : [],
    hookOptions: Array.isArray(state?.hookOptions) ? state.hookOptions : [],
  };
}

export function finalImageUrlForCarouselSlide(slide = {}) {
  return compactText(slide?.finalImageUrl || slide?.renderedImageUrl || slide?.enhancedImageUrl || slide?.sourceGridTileUrl || slide?.url || '');
}
