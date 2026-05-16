import 'server-only';

import AWS from '@/lib/aws-v3-compat';
import { FieldValue } from 'firebase-admin/firestore';
import { getNanoProvider } from '@/server/services/nanoBananaProviderSelector';
import { NANO_BACKENDS, NANO_VARIANTS } from '@/server/services/nanoBananaConfig';
import { generateRealEstateFalOpenAIImage } from '@/server/services/real-estate/falOpenAIImage.js';
import { renderMasterVoiceoverTrack, uploadAudioBufferToS3 } from '@/lib/audio/voiceoverTimeline.js';
import { runFalSeedance2Video } from '@/server/services/falSeedance2Video.js';
import { runFalSyncLipsync } from '@/server/services/falSyncLipsync.js';
import { buildFallbackTalkingShotPromptPlan, planTalkingShotPrompts } from '@/server/services/real-estate/planTalkingShotPrompts.js';
import { buildRealEstateSeedancePrompt } from '@/server/services/real-estate/seedancePrompts.js';
import { compactText, REAL_ESTATE_SHOT_TYPES, slugify } from '@/lib/real-estate/shared.js';

const REAL_ESTATE_MIN_BASE_VIDEO_DURATION_SEC = 4;
const REAL_ESTATE_MAX_BASE_VIDEO_DURATION_SEC = 15;
const REAL_ESTATE_TALKING_LIPSYNC_SYNC_MODE = 'bounce';

function normalizeProvider(provider) {
  const normalized = String(provider || '').trim().toLowerCase();
  if (!normalized || normalized === 'gpt-image-2/edit' || normalized === 'fal:gpt-image-2/edit') return 'gpt-image-2/edit';
  if (normalized === 'nano_pro_google') return 'nano_pro_google';
  if (normalized === 'nano_pro_replicate') return 'nano_pro_replicate';
  return 'gpt-image-2/edit';
}

function getRequestedBaseVideoDurationSec(shotDurationSec) {
  const normalized = Number(shotDurationSec);
  if (!Number.isFinite(normalized) || normalized <= 0) {
    return REAL_ESTATE_MIN_BASE_VIDEO_DURATION_SEC;
  }
  return Math.max(
    REAL_ESTATE_MIN_BASE_VIDEO_DURATION_SEC,
    Math.min(REAL_ESTATE_MAX_BASE_VIDEO_DURATION_SEC, Math.ceil(normalized))
  );
}

function isTalkingShot(shot = {}) {
  return String(shot?.realEstate?.shotType || '').trim() === REAL_ESTATE_SHOT_TYPES.TALKING_ROOM;
}

function buildStagingPrompt({ shot, propertyAnalysis, avatarAnalysis }) {
  const sellingPoints = Array.isArray(propertyAnalysis?.sellingPoints) ? propertyAnalysis.sellingPoints.filter(Boolean).slice(0, 4) : [];
  const stagingConstraints = Array.isArray(propertyAnalysis?.stagingConstraints) ? propertyAnalysis.stagingConstraints.filter(Boolean).slice(0, 4) : [];
  return [
    'Edit the first image using the second image as the exact realtor identity reference.',
    'Preserve the room photo architecture, furniture, camera angle, and lighting.',
    'Insert the realtor naturally into the room at the correct scale.',
    'Keep the realtor standing in place, facing the camera naturally, with subtle professional gestures only.',
    'Do not make the realtor walk, stride, or change rooms.',
    `Room type: ${propertyAnalysis?.roomType || shot?.realEstate?.roomImage?.name || 'room'}.`,
    `Room description: ${propertyAnalysis?.description || 'Property room image.'}`,
    `Placement guidance: ${propertyAnalysis?.speakerPlacementHint || 'Keep the realtor near the edge of the frame without blocking the main feature.'}`,
    sellingPoints.length ? `Visible selling points to preserve: ${sellingPoints.join(', ')}` : '',
    stagingConstraints.length ? `Constraints: ${stagingConstraints.join(', ')}` : '',
    avatarAnalysis?.appearanceSummary ? `Realtor appearance: ${avatarAnalysis.appearanceSummary}` : '',
    avatarAnalysis?.clothingSummary ? `Clothing continuity: ${avatarAnalysis.clothingSummary}` : '',
    avatarAnalysis?.presenterStyle ? `Presenter style: ${avatarAnalysis.presenterStyle}` : '',
    shot?.realEstate?.spokenText ? `This shot corresponds to: "${shot.realEstate.spokenText}"` : '',
  ].filter(Boolean).join('\n');
}

function getS3Client(region) {
  return new AWS.S3({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region,
  });
}

async function loadOutputBuffer(result) {
  if (result?.b64) {
    return {
      buffer: Buffer.from(result.b64, 'base64'),
      contentType: result?.mime || 'image/png',
    };
  }
  if (typeof result?.dataUrl === 'string' && result.dataUrl.startsWith('data:')) {
    const match = result.dataUrl.match(/^data:(.*?);base64,(.*)$/);
    if (!match) throw new Error('Invalid generated image data URL');
    return {
      buffer: Buffer.from(match[2] || '', 'base64'),
      contentType: match[1] || 'image/png',
    };
  }
  if (result?.url) {
    const response = await fetch(result.url);
    if (!response.ok) throw new Error(`Failed to fetch staged image (${response.status})`);
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'image/png',
    };
  }
  throw new Error('Generated image result contained no usable payload');
}

async function uploadStagedImage({ projectId, lang, shotId, result, roomLabel }) {
  const bucket = process.env.S3_BUCKET || process.env.BUCKET_NAME;
  const region = process.env.S3_REGION || process.env.AWS_REGION;
  if (!bucket || !region) {
    if (result?.url) return { url: result.url, key: null };
    throw new Error('S3 is required to persist staged real-estate images');
  }

  const { buffer, contentType } = await loadOutputBuffer(result);
  const ext = contentType.includes('jpeg') ? 'jpg' : (contentType.includes('webp') ? 'webp' : 'png');
  const key = [
    'projects',
    projectId,
    'variants',
    lang,
    'shots',
    shotId,
    'image',
    `${Date.now()}-${slugify(roomLabel || 'room')}.${ext}`,
  ].join('/');

  const s3 = getS3Client(region);
  await s3.upload({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    ContentDisposition: 'inline',
    CacheControl: 'max-age=86400',
  }).promise();

  return {
    key,
    url: `https://${bucket}.s3.${region}.amazonaws.com/${key}`,
  };
}

async function stageSingleShot({
  provider,
  projectId,
  lang,
  shotId,
  shot,
  avatarImage,
  roomImage,
  propertyAnalysis,
  avatarAnalysis,
  aspectRatio,
}) {
  const promptText = buildStagingPrompt({ shot, propertyAnalysis, avatarAnalysis });
  const normalizedProvider = normalizeProvider(provider);
  let generated = null;

  if (normalizedProvider === 'gpt-image-2/edit') {
    generated = await generateRealEstateFalOpenAIImage({
      promptText,
      imageUrls: [roomImage.url, avatarImage.url],
      textModel: 'openai/gpt-image-2',
      imageSize: 'auto',
      quality: 'high',
      outputFormat: 'png',
    });
  } else {
    const backend = normalizedProvider === 'nano_pro_replicate'
      ? NANO_BACKENDS.REPLICATE
      : NANO_BACKENDS.GOOGLE;
    const nano = getNanoProvider({ backend, variant: NANO_VARIANTS.PRO });
    generated = await nano.composite({
      baseImageUrl: roomImage.url,
      productImageUrl: avatarImage.url,
      aspectRatio,
      promptJson: promptText,
      resolution: '1K',
    });
    generated = {
      ...generated,
      provider: normalizedProvider,
      revisedPrompt: null,
    };
  }

  const uploaded = await uploadStagedImage({
    projectId,
    lang,
    shotId,
    result: generated,
    roomLabel: shot?.realEstate?.roomImage?.name || shot?.realEstate?.shotType,
  });

  return {
    url: uploaded.url,
    key: uploaded.key,
    provider: generated?.provider || normalizedProvider,
    model: generated?.model || null,
    requestId: generated?.requestId || null,
    promptText,
    revisedPrompt: generated?.revisedPrompt || null,
  };
}

async function sliceTalkingAudio({ projectId, lang, shotId, voiceoverUrl, startSec, endSec }) {
  const rendered = await renderMasterVoiceoverTrack([{
    kind: 'speech_source_slice',
    id: shotId,
    sourceAudioUrl: voiceoverUrl,
    sourceStartSec: startSec,
    sourceEndSec: endSec,
  }]);
  if (!rendered?.ok || !Buffer.isBuffer(rendered?.buffer) || !rendered.buffer.length) {
    throw new Error(`Failed to render real-estate talking audio slice (${rendered?.reason || 'unknown'})`);
  }
  const uploaded = await uploadAudioBufferToS3({
    buffer: rendered.buffer,
    projectId,
    lang,
    keyPrefix: `shots/${shotId}/audio`,
  });
  if (!uploaded?.url) throw new Error('Failed to upload talking audio slice');
  return uploaded;
}

async function loadGenerationContext({ firestore, projectId, lang, shotId }) {
  const projectRef = firestore.doc(`projects/${projectId}`);
  const variantRef = firestore.doc(`projects/${projectId}/variants/${lang}`);
  const shotRef = firestore.doc(`projects/${projectId}/variants/${lang}/shots/${shotId}`);
  const [projectSnap, variantSnap, shotSnap] = await Promise.all([projectRef.get(), variantRef.get(), shotRef.get()]);
  if (!projectSnap.exists || !variantSnap.exists || !shotSnap.exists) {
    throw new Error('Project, variant, or shot not found');
  }

  const project = projectSnap.data() || {};
  const variant = variantSnap.data() || {};
  const shot = { id: shotSnap.id, ...(shotSnap.data() || {}) };
  const aspectRatio = String(project?.realEstate?.aspectRatio || project?.aspectRatio || '16:9');
  const avatarImage = project?.realEstate?.avatarImage || null;
  const roomImage = shot?.realEstate?.roomImage || null;
  const analysis = variant?.realEstate?.analysis?.data || {};
  const propertyAnalysisList = Array.isArray(analysis?.properties) ? analysis.properties : [];
  const propertyAnalysis = propertyAnalysisList.find((item) => String(item?.imageName || '').trim() === String(roomImage?.name || '').trim()) || null;
  const avatarAnalysis = analysis?.avatar || null;
  if (!avatarImage?.url || !roomImage?.url) {
    throw new Error('Avatar image and room image must be available before generating shot media');
  }

  return {
    projectRef,
    variantRef,
    shotRef,
    project,
    variant,
    shot,
    aspectRatio,
    avatarImage,
    roomImage,
    propertyAnalysis,
    avatarAnalysis,
  };
}

async function markShotGenerationRunning({ shotRef, shot, normalizedProvider }) {
  await shotRef.set({
    realEstate: {
      ...(shot?.realEstate || {}),
      generation: {
        ...(shot?.realEstate?.generation || {}),
        status: 'running',
        provider: normalizedProvider,
        error: null,
        startedAt: FieldValue.serverTimestamp(),
      },
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

async function persistGenerationError({ shotRef, shot, normalizedProvider, error }) {
  await shotRef.set({
    realEstate: {
      ...(shot?.realEstate || {}),
      generation: {
        ...(shot?.realEstate?.generation || {}),
        status: 'error',
        provider: normalizedProvider,
        error: error?.message || 'Shot generation failed',
        failedAt: FieldValue.serverTimestamp(),
      },
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

async function persistPreparedStagedImage({ shotRef, shot, stagedImage, aspectRatio }) {
  await shotRef.set({
    media: {
      image: {
        url: stagedImage.url,
        provider: stagedImage.provider,
        prompt: stagedImage.promptText,
        aspectRatio,
      },
    },
    realEstate: {
      ...(shot?.realEstate || {}),
      stagedImage,
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function prepareRealEstateShotMedia({
  firestore,
  projectId,
  lang,
  shotId,
  provider = 'gpt-image-2/edit',
} = {}) {
  if (!firestore) throw new Error('firestore is required');
  if (!projectId || !lang || !shotId) throw new Error('projectId, lang, and shotId are required');

  const context = await loadGenerationContext({ firestore, projectId, lang, shotId });
  const normalizedProvider = normalizeProvider(provider || context.variant?.realEstate?.imageProvider || 'gpt-image-2/edit');
  await markShotGenerationRunning({
    shotRef: context.shotRef,
    shot: context.shot,
    normalizedProvider,
  });

  const stagedImage = await stageSingleShot({
    provider: normalizedProvider,
    projectId,
    lang,
    shotId,
    shot: context.shot,
    avatarImage: context.avatarImage,
    roomImage: context.roomImage,
    propertyAnalysis: context.propertyAnalysis,
    avatarAnalysis: context.avatarAnalysis,
    aspectRatio: context.aspectRatio,
  });

  await persistPreparedStagedImage({
    shotRef: context.shotRef,
    shot: context.shot,
    stagedImage,
    aspectRatio: context.aspectRatio,
  });

  return {
    ...context,
    normalizedProvider,
    stagedImage,
    isTalking: isTalkingShot(context.shot),
  };
}

export async function persistTalkingShotPromptPlan({
  prepared,
  promptPlan,
  promptPlannerModel = null,
} = {}) {
  if (!prepared?.shotRef || !prepared?.shot) throw new Error('prepared shot context is required');
  if (!promptPlan) return;

  await prepared.shotRef.set({
    realEstate: {
      ...(prepared.shot?.realEstate || {}),
      promptPlan: {
        ...promptPlan,
        model: promptPlannerModel || null,
        completedAt: FieldValue.serverTimestamp(),
      },
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function finalizePreparedRealEstateShotMedia({
  prepared,
  promptPlan = null,
  promptPlannerModel = null,
} = {}) {
  if (!prepared?.shotRef || !prepared?.shot) throw new Error('prepared shot context is required');

  const shotDurationSec = Math.max(1, Number(prepared.shot?.endSec || 0) - Number(prepared.shot?.startSec || 0));
  const requestedDuration = getRequestedBaseVideoDurationSec(shotDurationSec);
  const promptText = buildRealEstateSeedancePrompt({
    shot: prepared.shot,
    propertyAnalysis: prepared.propertyAnalysis,
    promptPlan,
  });

  const seedance = await runFalSeedance2Video({
    prompt: promptText,
    imageUrl: prepared.stagedImage.url,
    inputOverrides: {
      aspect_ratio: prepared.aspectRatio,
      duration: requestedDuration,
      resolution: '720p',
    },
  });

  let audioSlice = null;
  let lipsync = null;
  if (prepared.isTalking) {
    const voiceoverUrl = String(prepared.variant?.voiceover?.url || '').trim();
    if (!voiceoverUrl) {
      throw new Error('Voiceover must be generated before talking shot media');
    }
    audioSlice = await sliceTalkingAudio({
      projectId: prepared.projectRef.id,
      lang: prepared.variantRef.id,
      shotId: prepared.shot.id,
      voiceoverUrl,
      startSec: Number(prepared.shot?.startSec || 0),
      endSec: Number(prepared.shot?.endSec || 0),
    });
    lipsync = await runFalSyncLipsync({
      videoUrl: seedance.url,
      audioUrl: audioSlice.url,
      syncMode: REAL_ESTATE_TALKING_LIPSYNC_SYNC_MODE,
    });
  }

  const finalVideoUrl = lipsync?.url || seedance?.url || null;
  await prepared.shotRef.set({
    media: {
      image: {
        url: prepared.stagedImage.url,
        provider: prepared.stagedImage.provider,
        prompt: prepared.stagedImage.promptText,
        aspectRatio: prepared.aspectRatio,
      },
      video: finalVideoUrl ? {
        url: finalVideoUrl,
        provider: lipsync?.provider || seedance?.provider,
        model: lipsync?.model || seedance?.model || null,
        prompt: compactText(promptText, 2000),
        aspectRatio: prepared.aspectRatio,
        durationSec: shotDurationSec,
        clip: {
          mode: 'asset_relative',
          startSec: 0,
          endSec: shotDurationSec,
        },
      } : null,
    },
    realEstate: {
      ...(prepared.shot?.realEstate || {}),
      stagedImage: prepared.stagedImage,
      ...(prepared.isTalking && promptPlan ? {
        promptPlan: {
          ...promptPlan,
          model: promptPlannerModel || null,
          completedAt: FieldValue.serverTimestamp(),
        },
      } : {}),
      seedance: {
        baseVideoUrl: seedance?.url || null,
        provider: seedance?.provider || null,
        model: seedance?.model || null,
        requestId: seedance?.requestId || null,
        requestedDurationSec: requestedDuration,
        prompt: compactText(promptText, 2400),
      },
      lipsync: lipsync ? {
        finalVideoUrl: lipsync.url,
        provider: lipsync.provider,
        model: lipsync.model,
        requestId: lipsync.requestId || null,
        syncMode: REAL_ESTATE_TALKING_LIPSYNC_SYNC_MODE,
        audioSliceUrl: audioSlice?.url || null,
        audioSliceKey: audioSlice?.key || null,
      } : {},
      generation: {
        ...(prepared.shot?.realEstate?.generation || {}),
        status: 'ready',
        provider: prepared.normalizedProvider,
        error: null,
        generatedAt: FieldValue.serverTimestamp(),
        hasTalkingPass: prepared.isTalking,
      },
    },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  return {
    stagedImage: prepared.stagedImage,
    seedance,
    lipsync,
    finalVideoUrl,
    promptPlan,
  };
}

export async function generateRealEstateShotMedia({
  firestore,
  projectId,
  lang,
  shotId,
  provider = 'gpt-image-2/edit',
} = {}) {
  if (!firestore) throw new Error('firestore is required');
  if (!projectId || !lang || !shotId) throw new Error('projectId, lang, and shotId are required');

  let prepared = null;
  try {
    prepared = await prepareRealEstateShotMedia({
      firestore,
      projectId,
      lang,
      shotId,
      provider,
    });

    let promptPlan = null;
    let promptPlannerModel = null;
    if (prepared.isTalking) {
      const planned = await planTalkingShotPrompts({
        shots: [{
          shot: prepared.shot,
          propertyAnalysis: prepared.propertyAnalysis,
          stagedImage: prepared.stagedImage,
        }],
      });
      promptPlan = planned.promptPlans?.[0]?.promptPlan
        || buildFallbackTalkingShotPromptPlan({
          shot: prepared.shot,
          propertyAnalysis: prepared.propertyAnalysis,
        });
      promptPlannerModel = planned.model || null;
      await persistTalkingShotPromptPlan({
        prepared,
        promptPlan,
        promptPlannerModel,
      });
    }

    return await finalizePreparedRealEstateShotMedia({
      prepared,
      promptPlan,
      promptPlannerModel,
    });
  } catch (error) {
    if (prepared?.shotRef && prepared?.shot) {
      await persistGenerationError({
        shotRef: prepared.shotRef,
        shot: prepared.shot,
        normalizedProvider: prepared.normalizedProvider,
        error,
      });
    } else if (firestore && projectId && lang && shotId) {
      const fallbackContext = await loadGenerationContext({ firestore, projectId, lang, shotId }).catch(() => null);
      if (fallbackContext?.shotRef && fallbackContext?.shot) {
        await persistGenerationError({
          shotRef: fallbackContext.shotRef,
          shot: fallbackContext.shot,
          normalizedProvider: normalizeProvider(provider),
          error,
        });
      }
    }
    throw error;
  }
}

