import 'server-only';

import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { buildDefaultShotOverlayScene } from '@/lib/shotOverlay/shared.js';
import {
  compactText,
  getNormalizedRealEstateShotType,
  REAL_ESTATE_SHOT_TYPES,
} from '@/lib/real-estate/shared.js';

function buildOverlayScene({ overlayIntent, aspectRatio, shotDurationMs }) {
  if (!overlayIntent) return null;
  const lines = Array.isArray(overlayIntent?.lines) ? overlayIntent.lines.filter(Boolean) : [];
  const copy = [overlayIntent?.title, ...lines].filter(Boolean).join(' • ');
  const scene = buildDefaultShotOverlayScene({
    textOverlayCopy: copy,
    aspectRatio,
    shotDurationMs,
    presetId: 'editorial_black',
  });
  if (scene?.layers?.[0]) {
    scene.layers[0].timing = {
      startMs: Number.isFinite(Number(overlayIntent?.startMs)) ? Math.max(0, Math.round(Number(overlayIntent.startMs))) : 0,
      endMs: Number.isFinite(Number(overlayIntent?.endMs))
        ? Math.max(0, Math.round(Number(overlayIntent.endMs)))
        : Math.max(0, Math.round(shotDurationMs)),
    };
    scene.layers[0].editableMeta = {
      ...(scene.layers[0].editableMeta || {}),
      hyperframeOverlay: {
        title: overlayIntent?.title || null,
        lines,
        badge: overlayIntent?.badge || null,
        stylePreset: overlayIntent?.stylePreset || 'modern_real_estate',
        position: overlayIntent?.position || 'bottom_left',
      },
    };
  }
  return scene;
}

export async function materializeRealEstateShots({
  firestore,
  projectId,
  lang,
  project = {},
  variant = {},
} = {}) {
  if (!firestore) throw new Error('firestore is required');
  if (!projectId || !lang) throw new Error('projectId and lang are required');

  const variantRealEstate = variant?.realEstate || {};
  const sequenceItems = Array.isArray(variantRealEstate?.sequence?.items) ? variantRealEstate.sequence.items : [];
  const timingItems = Array.isArray(variantRealEstate?.sequenceTiming?.items) ? variantRealEstate.sequenceTiming.items : [];
  const overlayIntents = Array.isArray(variantRealEstate?.sequence?.overlayIntents) ? variantRealEstate.sequence.overlayIntents : [];
  const talkingBlocks = Array.isArray(variantRealEstate?.talkingBlocks) ? variantRealEstate.talkingBlocks : [];
  const propertyImages = Array.isArray(project?.realEstate?.propertyImages) ? project.realEstate.propertyImages : [];
  const aspectRatio = String(project?.realEstate?.aspectRatio || project?.aspectRatio || '16:9');

  const propertyById = new Map(propertyImages.map((image) => [String(image?.id || '').trim(), image]));
  const talkingBlockById = new Map(talkingBlocks.map((block) => [String(block?.id || '').trim(), block]));
  const timingBySequenceId = new Map(timingItems.map((item) => [String(item?.sequenceItemId || '').trim(), item]));
  const overlayById = new Map(overlayIntents.map((overlay) => [String(overlay?.id || '').trim(), overlay]));

  const shotsRef = firestore.collection(`projects/${projectId}/variants/${lang}/shots`);
  const existingSnap = await shotsRef.orderBy('sortIndex').get();
  const existingShots = existingSnap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  const existingBySequenceId = new Map(existingShots.map((shot) => [
    String(shot?.realEstate?.sequenceItemId || shot?.plan?.realEstate?.sequenceItemId || '').trim(),
    shot,
  ]).filter(([key]) => !!key));

  const batch = firestore.batch();
  const now = FieldValue.serverTimestamp();
  const matchedExistingShotIds = new Set();
  const shotIds = [];

  for (const [index, sequenceItem] of sequenceItems.entries()) {
    const timing = timingBySequenceId.get(String(sequenceItem?.id || '').trim()) || null;
    if (!timing) continue;
    const startSec = Number(timing?.startSec || 0);
    const endSec = Number(timing?.endSec || 0);
    const durationSec = Math.max(0, endSec - startSec);
    const isTalking = String(sequenceItem?.shotType || '') === REAL_ESTATE_SHOT_TYPES.TALKING_ROOM;
    if (durationSec <= 0 && !isTalking) continue;

    const existing = existingBySequenceId.get(String(sequenceItem?.id || '').trim()) || null;
    if (existing?.id) matchedExistingShotIds.add(String(existing.id));
    const shotId = String(existing?.id || crypto.randomUUID());
    const propertyImage = propertyById.get(String(sequenceItem?.roomImageId || '').trim()) || null;
    const talkingBlock = sequenceItem?.sourceTalkingBlockId
      ? (talkingBlockById.get(String(sequenceItem.sourceTalkingBlockId).trim()) || null)
      : null;
    const overlayIntent = overlayById.get(String(sequenceItem?.overlayIntentId || '').trim()) || null;
    const shotDurationMs = Math.max(0, Math.round(durationSec * 1000));
    const overlayScene = buildOverlayScene({
      overlayIntent,
      aspectRatio,
      shotDurationMs,
    });

    const mediaImageUrl = compactText(
      existing?.realEstate?.stagedImage?.url
      || propertyImage?.url
      || '',
      2000
    ) || null;

    batch.set(shotsRef.doc(shotId), {
      id: shotId,
      sortIndex: Math.round(startSec * 1000) + index,
      type: getNormalizedRealEstateShotType(sequenceItem?.shotType),
      layout: 'single',
      disabled: false,
      startSec,
      endSec,
      aiPrompt: compactText(sequenceItem?.spokenText || sequenceItem?.roomLabel || sequenceItem?.label || 'real estate shot', 1200),
      media: {
        image: mediaImageUrl ? {
          url: mediaImageUrl,
          provider: 'real_estate_input',
          aspectRatio,
        } : null,
        video: existing?.media?.video || null,
      },
      plan: {
        sourceType: 'real_estate',
        op: isTalking ? 'seedance_then_lipsync' : 'seedance_only',
        text: compactText(sequenceItem?.spokenText || '', 2000) || null,
        realEstate: {
          sequenceItemId: sequenceItem?.id || null,
          talkingBlockId: sequenceItem?.sourceTalkingBlockId || null,
          overlayIntentId: sequenceItem?.overlayIntentId || null,
          timingMode: timing?.timingMode || null,
          spokenFocus: compactText(sequenceItem?.spokenFocus || talkingBlock?.spokenFocus || '', 240) || null,
          speechIntent: compactText(sequenceItem?.speechIntent || talkingBlock?.speechIntent || '', 120) || null,
          gestureIntent: compactText(sequenceItem?.gestureIntent || talkingBlock?.gestureIntent || '', 120) || null,
          speechStartSec: Number.isFinite(Number(timing?.speechStartSec)) ? Number(timing.speechStartSec) : null,
          speechEndSec: Number.isFinite(Number(timing?.speechEndSec)) ? Number(timing.speechEndSec) : null,
          boundaryMode: compactText(timing?.boundaryMode || '', 120) || null,
        },
      },
      realEstate: {
        sequenceItemId: sequenceItem?.id || null,
        shotType: sequenceItem?.shotType || null,
        roomImage: propertyImage ? {
          id: propertyImage.id,
          name: propertyImage.name,
          url: propertyImage.url,
          key: propertyImage.key || null,
        } : null,
        stagedImage: existing?.realEstate?.stagedImage || null,
        seedance: existing?.realEstate?.seedance || {},
        lipsync: existing?.realEstate?.lipsync || {},
        talkingBlockId: talkingBlock?.id || sequenceItem?.sourceTalkingBlockId || null,
        spokenText: compactText(sequenceItem?.spokenText || talkingBlock?.text || '', 2000) || null,
        spokenFocus: compactText(sequenceItem?.spokenFocus || talkingBlock?.spokenFocus || '', 240) || null,
        speechIntent: compactText(sequenceItem?.speechIntent || talkingBlock?.speechIntent || '', 120) || null,
        gestureIntent: compactText(sequenceItem?.gestureIntent || talkingBlock?.gestureIntent || '', 120) || null,
        overlayIntent: overlayIntent || null,
        speechStartSec: Number.isFinite(Number(timing?.speechStartSec)) ? Number(timing.speechStartSec) : null,
        speechEndSec: Number.isFinite(Number(timing?.speechEndSec)) ? Number(timing.speechEndSec) : null,
        boundaryMode: compactText(timing?.boundaryMode || '', 120) || null,
      },
      ...(overlayScene ? { overlayScene } : {}),
      updatedAt: now,
      ...(existing ? {} : { createdAt: now }),
    }, { merge: true });
    shotIds.push(shotId);
  }

  for (const existing of existingShots) {
    if (matchedExistingShotIds.has(String(existing.id))) continue;
    if (String(existing?.plan?.sourceType || '') !== 'real_estate') continue;
    batch.set(shotsRef.doc(String(existing.id)), {
      disabled: true,
      updatedAt: now,
    }, { merge: true });
  }

  await batch.commit();
  return {
    shotIds,
    materializedCount: shotIds.length,
  };
}
