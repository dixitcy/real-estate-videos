export const REAL_ESTATE_SCHEMA_VERSION = 1;
export const REAL_ESTATE_DEFAULT_LANG = 'en';
export const REAL_ESTATE_DEFAULT_DURATION_SEC = 15;
export const REAL_ESTATE_DEFAULT_MAX_SHOTS = 3;
export const REAL_ESTATE_MAX_SHOTS_LIMIT = 6;
export const REAL_ESTATE_ALLOWED_ASPECT_RATIOS = ['16:9', '9:16', '1:1'];
export const REAL_ESTATE_ALLOWED_IMAGE_PROVIDERS = ['gpt-image-2/edit', 'nano_pro_google', 'nano_pro_replicate'];

export const REAL_ESTATE_SHOT_TYPES = {
  HERO_EXTERIOR: 'hero_exterior',
  TALKING_ROOM: 'talking_room',
  ACTION_ROOM: 'action_room',
  HERO_OUTRO: 'hero_outro',
};

export const REAL_ESTATE_NORMALIZED_SHOT_TYPES = {
  [REAL_ESTATE_SHOT_TYPES.HERO_EXTERIOR]: 'real_estate_hero_exterior',
  [REAL_ESTATE_SHOT_TYPES.TALKING_ROOM]: 'real_estate_talking_room',
  [REAL_ESTATE_SHOT_TYPES.ACTION_ROOM]: 'real_estate_action_room',
  [REAL_ESTATE_SHOT_TYPES.HERO_OUTRO]: 'real_estate_hero_outro',
};

export function normalizeRealEstateAspectRatio(value) {
  const normalized = String(value || '').trim();
  return REAL_ESTATE_ALLOWED_ASPECT_RATIOS.includes(normalized) ? normalized : '16:9';
}

export function normalizeRealEstateMaxShots(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return REAL_ESTATE_DEFAULT_MAX_SHOTS;
  return Math.max(1, Math.min(REAL_ESTATE_MAX_SHOTS_LIMIT, parsed));
}

export function normalizeRealEstateImageProvider(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized || normalized === 'gpt-image-2' || normalized === 'fal:gpt-image-2/edit') {
    return 'gpt-image-2/edit';
  }
  return REAL_ESTATE_ALLOWED_IMAGE_PROVIDERS.includes(normalized)
    ? normalized
    : 'gpt-image-2/edit';
}

export function slugify(value, fallback = 'item') {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

export function compactText(value, maxLength = 2000) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  return normalized.slice(0, maxLength);
}

export function createEmptyRealEstateState({ imageProvider = 'gpt-image-2/edit' } = {}) {
  return {
    schemaVersion: REAL_ESTATE_SCHEMA_VERSION,
    status: 'inputs_pending',
    imageProvider: normalizeRealEstateImageProvider(imageProvider),
    analysis: {
      status: 'idle',
      data: null,
      model: null,
      error: null,
      completedAt: null,
    },
    script: {
      status: 'idle',
      data: null,
      notes: [],
      model: null,
      error: null,
      completedAt: null,
    },
    voiceover: {
      status: 'idle',
      provider: null,
      voiceId: null,
      model: null,
      audioUrl: null,
      error: null,
      completedAt: null,
    },
    sequence: {
      status: 'idle',
      items: [],
      overlayIntents: [],
      error: null,
      completedAt: null,
    },
    sequenceTiming: {
      status: 'idle',
      mode: 'real_estate_gap_allocation_v1',
      totalDurationSec: 0,
      anchors: [],
      gaps: [],
      items: [],
      error: null,
      completedAt: null,
    },
    talkingBlocks: [],
    generation: {
      shotCount: 0,
      generatedShotCount: 0,
      overlayCount: 0,
      renderedOverlayCount: 0,
      lastGeneratedShotId: null,
      lastRenderedOverlayShotId: null,
    },
    compile: {
      status: 'idle',
      workflowId: null,
      startedAt: null,
      error: null,
    },
  };
}

export function buildEmptyRealEstateProjectData({
  brief = '',
  aspectRatio = '16:9',
  maxShots = REAL_ESTATE_DEFAULT_MAX_SHOTS,
} = {}) {
  return {
    schemaVersion: REAL_ESTATE_SCHEMA_VERSION,
    brief: compactText(brief, 8000),
    aspectRatio: normalizeRealEstateAspectRatio(aspectRatio),
    maxShots: normalizeRealEstateMaxShots(maxShots),
    avatarImage: null,
    propertyImages: [],
    heroCandidates: {
      exterior: null,
      outro: null,
    },
  };
}

export function normalizeRealEstateSequenceItem(input = {}) {
  const shotType = String(input?.shotType || '').trim().toLowerCase();
  return {
    id: compactText(input?.id || '', 120) || null,
    shotType: Object.values(REAL_ESTATE_SHOT_TYPES).includes(shotType)
      ? shotType
      : REAL_ESTATE_SHOT_TYPES.ACTION_ROOM,
    label: compactText(input?.label || '', 160) || null,
    roomImageId: compactText(input?.roomImageId || '', 120) || null,
    roomImageName: compactText(input?.roomImageName || '', 240) || null,
    roomLabel: compactText(input?.roomLabel || '', 160) || null,
    spokenText: compactText(input?.spokenText || '', 2000) || null,
    spokenFocus: compactText(input?.spokenFocus || '', 240) || null,
    speechIntent: compactText(input?.speechIntent || '', 120) || null,
    gestureIntent: compactText(input?.gestureIntent || '', 120) || null,
    sourceTalkingBlockId: compactText(input?.sourceTalkingBlockId || '', 120) || null,
    overlayIntentId: compactText(input?.overlayIntentId || '', 120) || null,
    hostSequenceItemId: compactText(input?.hostSequenceItemId || '', 120) || null,
    notes: compactText(input?.notes || '', 400) || null,
    enabled: input?.enabled !== false,
    timingHints: input?.timingHints && typeof input.timingHints === 'object'
      ? input.timingHints
      : {},
  };
}

export function normalizeRealEstateTalkingBlock(input = {}) {
  const startSec = Number(input?.startSec);
  const endSec = Number(input?.endSec);
  return {
    id: compactText(input?.id || '', 120) || null,
    imageId: compactText(input?.imageId || '', 120) || null,
    imageName: compactText(input?.imageName || '', 240) || null,
    roomLabel: compactText(input?.roomLabel || '', 160) || null,
    text: compactText(input?.text || '', 2000) || null,
    spokenFocus: compactText(input?.spokenFocus || '', 240) || null,
    speechIntent: compactText(input?.speechIntent || '', 120) || null,
    gestureIntent: compactText(input?.gestureIntent || '', 120) || null,
    wordStart: Number.isFinite(Number(input?.wordStart)) ? Number(input.wordStart) : null,
    wordEnd: Number.isFinite(Number(input?.wordEnd)) ? Number(input.wordEnd) : null,
    startSec: Number.isFinite(startSec) ? startSec : null,
    endSec: Number.isFinite(endSec) ? endSec : null,
    durationSec: (
      Number.isFinite(startSec)
      && Number.isFinite(endSec)
      && endSec > startSec
    ) ? Number((endSec - startSec).toFixed(3)) : null,
    overlayIntent: input?.overlayIntent && typeof input.overlayIntent === 'object'
      ? input.overlayIntent
      : null,
    generation: input?.generation && typeof input.generation === 'object'
      ? input.generation
      : {},
  };
}

export function normalizeRealEstateSequenceTiming(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    status: compactText(source?.status || '', 80) || 'idle',
    mode: compactText(source?.mode || '', 120) || 'real_estate_gap_allocation_v1',
    totalDurationSec: Number.isFinite(Number(source?.totalDurationSec))
      ? Number(source.totalDurationSec)
      : 0,
    anchors: Array.isArray(source?.anchors) ? source.anchors : [],
    gaps: Array.isArray(source?.gaps) ? source.gaps : [],
    items: Array.isArray(source?.items) ? source.items : [],
    error: compactText(source?.error || '', 400) || null,
    completedAt: source?.completedAt || null,
  };
}

export function getNormalizedRealEstateShotType(shotType) {
  return REAL_ESTATE_NORMALIZED_SHOT_TYPES[shotType] || REAL_ESTATE_NORMALIZED_SHOT_TYPES[REAL_ESTATE_SHOT_TYPES.ACTION_ROOM];
}
