import 'server-only';

import {
  compactText,
  normalizeRealEstateSequenceItem,
  normalizeRealEstateTalkingBlock,
  normalizeRealEstateMaxShots,
  REAL_ESTATE_DEFAULT_MAX_SHOTS,
  REAL_ESTATE_SHOT_TYPES,
} from '@/lib/real-estate/shared.js';

function normalizeRoomType(value = '') {
  return String(value || '').trim().toLowerCase();
}

function isExteriorRoomType(roomType = '') {
  const value = normalizeRoomType(roomType);
  return value.includes('exterior')
    || value.includes('front')
    || value.includes('facade')
    || value.includes('entrance')
    || value.includes('driveway')
    || value.includes('street');
}

function isOutroRoomType(roomType = '') {
  const value = normalizeRoomType(roomType);
  return value.includes('balcony')
    || value.includes('patio')
    || value.includes('terrace')
    || value.includes('deck')
    || value.includes('yard')
    || value.includes('garden')
    || value.includes('backyard')
    || value.includes('pool');
}

function isActionRoomType(roomType = '') {
  const value = normalizeRoomType(roomType);
  return !isExteriorRoomType(value) && !isOutroRoomType(value);
}

function escapeRegExp(value = '') {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function uniqueOrderedStrings(values = []) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const normalized = compactText(value, 240);
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
  }
  return out;
}

function inferSpokenFocus({ text = '', propertyAnalysis = {}, roomLabel = '' }) {
  const line = compactText(text, 2000);
  const lower = line.toLowerCase();
  const candidates = uniqueOrderedStrings([
    propertyAnalysis?.narrationFocus,
    ...(Array.isArray(propertyAnalysis?.sellingPoints) ? propertyAnalysis.sellingPoints : []),
    propertyAnalysis?.roomType,
    roomLabel,
  ]);

  for (const candidate of candidates) {
    if (candidate.length < 4) continue;
    const pattern = new RegExp(`\\b${escapeRegExp(candidate.toLowerCase())}\\b`);
    if (pattern.test(lower)) return candidate;
  }

  const normalizedTokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  for (const candidate of candidates) {
    const candidateTokens = candidate.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!candidateTokens.length) continue;
    const matched = candidateTokens.filter((token) => normalizedTokens.includes(token));
    if (matched.length >= Math.max(1, Math.floor(candidateTokens.length / 2))) {
      return candidate;
    }
  }

  return candidates[0] || compactText(roomLabel, 160) || 'the main feature of the room';
}

function inferSpeechIntent(text = '', spokenFocus = '') {
  const lower = compactText(text, 2000).toLowerCase();
  const focus = compactText(spokenFocus, 240).toLowerCase();

  if (/\bwelcome\b|\bcome on in\b|\bthis home\b|\bhere we are\b/.test(lower)) return 'welcome';
  if (/\bstep outside\b|\boutdoor\b|\bprivate patio\b|\bterrace\b|\bbalcony\b|\binviting\b/.test(lower)) return 'invite';
  if (/\bsteps from\b|\bminutes from\b|\bclose to\b|\bnear\b|\bwalk to\b/.test(lower)) return 'convenience';
  if (/\bopen layout\b|\bopen plan\b|\bconnect\b|\bflow\b/.test(lower)) return 'layout';
  if (/\bluxury\b|\bboutique\b|\bdesigner\b|\bpremium\b|\bprivate\b/.test(lower) || /\bfireplace\b/.test(focus)) return 'luxury';
  if (/\bfeaturing\b|\bhighlight\b|\bshowcase\b|\bnotice\b|\bwith\b/.test(lower)) return 'highlight';
  return 'present';
}

function inferGestureIntent({ speechIntent = '', spokenFocus = '' }) {
  const focus = compactText(spokenFocus, 240).toLowerCase();
  switch (speechIntent) {
    case 'welcome':
      return 'welcome';
    case 'invite':
      return 'invite';
    case 'layout':
      return 'emphasize';
    case 'highlight':
      return focus ? 'point_out' : 'present';
    case 'convenience':
    case 'luxury':
    case 'present':
    default:
      return 'present';
  }
}

function buildOverlayIntent({ item, propertyAnalysis }) {
  const sellingPoints = Array.isArray(propertyAnalysis?.sellingPoints)
    ? propertyAnalysis.sellingPoints.map((point) => String(point || '').trim()).filter(Boolean)
    : [];
  if (!sellingPoints.length) return null;

  return {
    id: `${item.id}-overlay`,
    hostSequenceItemId: item.id,
    title: compactText(item?.roomLabel || propertyAnalysis?.roomType || 'Property highlight', 80),
    lines: sellingPoints.slice(0, 3),
    badge: compactText(propertyAnalysis?.cameraAngle || '', 40) || null,
    stylePreset: 'modern_real_estate',
    position: item?.shotType === REAL_ESTATE_SHOT_TYPES.HERO_OUTRO ? 'top_right' : 'bottom_left',
    startMs: item?.shotType === REAL_ESTATE_SHOT_TYPES.TALKING_ROOM ? 240 : 160,
    endMs: item?.shotType === REAL_ESTATE_SHOT_TYPES.TALKING_ROOM ? 2600 : 2200,
  };
}

function chooseHeroCandidates(properties = []) {
  const exterior = properties.find((item) => isExteriorRoomType(item?.roomType));
  const outro = properties.find((item) => isOutroRoomType(item?.roomType));
  return {
    exterior: exterior ? {
      imageId: exterior.imageId || null,
      imageName: exterior.imageName || null,
      roomLabel: exterior.roomType || 'Exterior',
    } : null,
    outro: outro ? {
      imageId: outro.imageId || null,
      imageName: outro.imageName || null,
      roomLabel: outro.roomType || 'Outdoor space',
    } : null,
  };
}

export function planRealEstateSequence({
  analysis = {},
  scriptData = {},
  propertyImages = [],
  alignedSpans = [],
  maxShots = REAL_ESTATE_DEFAULT_MAX_SHOTS,
} = {}) {
  const normalizedMaxShots = normalizeRealEstateMaxShots(maxShots);
  const properties = Array.isArray(analysis?.properties) ? analysis.properties : [];
  const propertyByImageName = new Map(properties.map((item) => [String(item?.imageName || '').trim(), item]));
  const propertyById = new Map((Array.isArray(propertyImages) ? propertyImages : []).map((item) => [String(item?.id || '').trim(), item]));
  const propertyImageByName = new Map((Array.isArray(propertyImages) ? propertyImages : []).map((item) => [String(item?.name || '').trim(), item]));

  const talkingSource = Array.isArray(alignedSpans) && alignedSpans.length
    ? alignedSpans
    : (Array.isArray(scriptData?.shots) ? scriptData.shots : []);

  const talkingBlocks = talkingSource.map((entry, index) => {
    const image = propertyById.get(String(entry?.imageId || '').trim())
      || propertyImageByName.get(String(entry?.imageName || '').trim())
      || null;
    const propertyAnalysis = propertyByImageName.get(String(entry?.imageName || image?.name || '').trim()) || null;
    const spokenFocus = inferSpokenFocus({
      text: entry?.text || entry?.spokenText || '',
      propertyAnalysis,
      roomLabel: entry?.roomLabel || propertyAnalysis?.roomType || `Room ${index + 1}`,
    });
    const speechIntent = inferSpeechIntent(entry?.text || entry?.spokenText || '', spokenFocus);
    const gestureIntent = inferGestureIntent({ speechIntent, spokenFocus });
    return normalizeRealEstateTalkingBlock({
      id: entry?.id || `re_talking_${index + 1}`,
      imageId: image?.id || entry?.imageId || null,
      imageName: image?.name || entry?.imageName || null,
      roomLabel: entry?.roomLabel || propertyAnalysis?.roomType || `Room ${index + 1}`,
      text: entry?.text || entry?.spokenText || '',
      spokenFocus,
      speechIntent,
      gestureIntent,
      wordStart: entry?.wordStart ?? null,
      wordEnd: entry?.wordEnd ?? null,
      startSec: entry?.startSec ?? null,
      endSec: entry?.endSec ?? null,
      overlayIntent: propertyAnalysis ? buildOverlayIntent({
        item: {
          id: `seq-talk-${index + 1}`,
          shotType: REAL_ESTATE_SHOT_TYPES.TALKING_ROOM,
          roomLabel: entry?.roomLabel || propertyAnalysis?.roomType || `Room ${index + 1}`,
        },
        propertyAnalysis,
      }) : null,
    });
  }).filter((item) => item.id && item.text && item.imageId).slice(0, normalizedMaxShots);

  const heroCandidates = chooseHeroCandidates(properties.map((item) => {
    const image = propertyImageByName.get(String(item?.imageName || '').trim()) || null;
    return {
      ...item,
      imageId: image?.id || null,
    };
  }));

  const overlayIntents = [];
  const items = [];
  const actionCandidates = [];
  const extraSlotsBeforeActions = Math.max(0, normalizedMaxShots - talkingBlocks.length);
  const includeHeroExterior = !!heroCandidates.exterior && extraSlotsBeforeActions >= 1;
  const includeHeroOutro = !!heroCandidates.outro && extraSlotsBeforeActions >= (includeHeroExterior ? 2 : 1);

  if (includeHeroExterior) {
    const heroItem = normalizeRealEstateSequenceItem({
      id: 'seq-hero-exterior',
      shotType: REAL_ESTATE_SHOT_TYPES.HERO_EXTERIOR,
      label: 'Hero exterior',
      roomImageId: heroCandidates.exterior.imageId,
      roomImageName: heroCandidates.exterior.imageName,
      roomLabel: heroCandidates.exterior.roomLabel,
      notes: 'Use only when a suitable exterior/front-of-house image exists.',
    });
    const propertyAnalysis = propertyByImageName.get(String(heroCandidates.exterior.imageName || '').trim()) || null;
    const overlayIntent = propertyAnalysis ? buildOverlayIntent({ item: heroItem, propertyAnalysis }) : null;
    if (overlayIntent) {
      overlayIntents.push(overlayIntent);
      heroItem.overlayIntentId = overlayIntent.id;
    }
    items.push(heroItem);
  }

  talkingBlocks.forEach((block, index) => {
    const talkItem = normalizeRealEstateSequenceItem({
      id: `seq-talk-${index + 1}`,
      shotType: REAL_ESTATE_SHOT_TYPES.TALKING_ROOM,
      label: block.roomLabel,
      roomImageId: block.imageId,
      roomImageName: block.imageName,
      roomLabel: block.roomLabel,
      spokenText: block.text,
      spokenFocus: block.spokenFocus,
      speechIntent: block.speechIntent,
      gestureIntent: block.gestureIntent,
      sourceTalkingBlockId: block.id,
      notes: 'Fixed speech anchor derived from the aligned master voiceover.',
    });
    if (block.overlayIntent) {
      overlayIntents.push(block.overlayIntent);
      talkItem.overlayIntentId = block.overlayIntent.id;
    }
    items.push(talkItem);

    if (index < talkingBlocks.length - 1) {
      const propertyAnalysis = propertyByImageName.get(String(block.imageName || '').trim()) || null;
      if (isActionRoomType(propertyAnalysis?.roomType || block.roomLabel)) {
        actionCandidates.push(normalizeRealEstateSequenceItem({
          id: `seq-action-${index + 1}`,
          shotType: REAL_ESTATE_SHOT_TYPES.ACTION_ROOM,
          label: `${block.roomLabel || 'Room'} action beat`,
          roomImageId: block.imageId,
          roomImageName: block.imageName,
          roomLabel: block.roomLabel,
          notes: 'Non-speaking visual beat allocated into the gap after the talking anchor.',
        }));
      }
    }
  });

  const baseItemCount = items.length + (includeHeroOutro ? 1 : 0);
  const remainingSlots = Math.max(0, normalizedMaxShots - baseItemCount);
  if (remainingSlots > 0) {
    items.push(...actionCandidates.slice(0, remainingSlots));
  }

  if (includeHeroOutro) {
    const outroItem = normalizeRealEstateSequenceItem({
      id: 'seq-hero-outro',
      shotType: REAL_ESTATE_SHOT_TYPES.HERO_OUTRO,
      label: 'Hero outro',
      roomImageId: heroCandidates.outro.imageId,
      roomImageName: heroCandidates.outro.imageName,
      roomLabel: heroCandidates.outro.roomLabel,
      notes: 'Use only when a patio/balcony/backyard style image exists.',
    });
    const propertyAnalysis = propertyByImageName.get(String(heroCandidates.outro.imageName || '').trim()) || null;
    const overlayIntent = propertyAnalysis ? buildOverlayIntent({ item: outroItem, propertyAnalysis }) : null;
    if (overlayIntent) {
      overlayIntents.push(overlayIntent);
      outroItem.overlayIntentId = overlayIntent.id;
    }
    items.push(outroItem);
  }

  return {
    talkingBlocks,
    maxShots: normalizedMaxShots,
    sequence: {
      items: items.slice(0, normalizedMaxShots),
      overlayIntents,
    },
    heroCandidates,
  };
}
