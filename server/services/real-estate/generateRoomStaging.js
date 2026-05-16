import 'server-only';

import AWS from '@/lib/aws-v3-compat';
import { getNanoProvider } from '@/server/services/nanoBananaProviderSelector';
import { NANO_BACKENDS, NANO_VARIANTS } from '@/server/services/nanoBananaConfig';
import { generateRealEstateFalOpenAIImage } from '@/server/services/real-estate/falOpenAIImage.js';

function asString(value, fallback = '') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function normalizeProvider(provider) {
  const normalized = String(provider || '').trim().toLowerCase();
  if (!normalized || normalized === 'gpt-image-2' || normalized === 'gpt-image-2/edit') {
    return 'gpt-image-2/edit';
  }
  if (normalized === 'fal:gpt-image-2/edit') return 'gpt-image-2/edit';
  if (normalized === 'nano_pro_google') return 'nano_pro_google';
  if (normalized === 'nano_pro_replicate') return 'nano_pro_replicate';
  return 'gpt-image-2/edit';
}

function slugify(value, fallback = 'room') {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

function buildStagingPrompt({ shot, propertyAnalysis, avatarAnalysis }) {
  const roomType = asString(propertyAnalysis?.roomType, shot?.roomLabel || 'room');
  const description = asString(propertyAnalysis?.description, 'A polished interior property photo.');
  const placement = asString(
    propertyAnalysis?.speakerPlacementHint,
    'Place the realtor near the visual edge of the room without blocking key features.'
  );
  const narrationFocus = asString(
    propertyAnalysis?.narrationFocus,
    'Highlight the strongest visible feature of the room.'
  );
  const sellingPoints = Array.isArray(propertyAnalysis?.sellingPoints)
    ? propertyAnalysis.sellingPoints.filter(Boolean).slice(0, 4)
    : [];
  const stagingConstraints = Array.isArray(propertyAnalysis?.stagingConstraints)
    ? propertyAnalysis.stagingConstraints.filter(Boolean).slice(0, 4)
    : [];
  const continuityNotes = Array.isArray(avatarAnalysis?.continuityNotes)
    ? avatarAnalysis.continuityNotes.filter(Boolean).slice(0, 4)
    : [];

  return [
    'Edit the first image using the second image as the identity and appearance reference for the realtor.',
    `The first image is a ${roomType} photo inside a property listing.`,
    `The second image is the realtor who must be inserted into that exact room naturally.`,
    'Preserve the architecture, furniture, lighting, and camera framing of the room photo.',
    'Keep the realtor fully realistic, correctly scaled, standing in place, and facing the camera naturally.',
    'Use only subtle conversational hand gestures. Do not depict walking, stepping, leaning dramatically, or moving across the room.',
    'Do not add extra people, do not alter the room layout, and do not block the primary focal features of the room.',
    `Room description: ${description}`,
    `Placement guidance: ${placement}`,
    `Narration focus: ${narrationFocus}`,
    sellingPoints.length ? `Visible selling points to preserve: ${sellingPoints.join(', ')}` : '',
    stagingConstraints.length ? `Staging constraints: ${stagingConstraints.join(', ')}` : '',
    avatarAnalysis?.appearanceSummary ? `Realtor appearance: ${avatarAnalysis.appearanceSummary}` : '',
    avatarAnalysis?.clothingSummary ? `Realtor clothing continuity: ${avatarAnalysis.clothingSummary}` : '',
    avatarAnalysis?.presenterStyle ? `Realtor vibe: ${avatarAnalysis.presenterStyle}` : '',
    continuityNotes.length ? `Continuity notes: ${continuityNotes.join(', ')}` : '',
    shot?.spokenText ? `This room beat corresponds to the spoken line: "${shot.spokenText}"` : '',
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
    if (!response.ok) {
      throw new Error(`Failed to fetch generated image output (${response.status})`);
    }
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'image/png',
    };
  }

  throw new Error('Generated image result contained no usable image payload');
}

async function uploadStagedImage({ sessionId, shot, result }) {
  const bucket = process.env.S3_BUCKET || process.env.BUCKET_NAME;
  const region = process.env.S3_REGION || process.env.AWS_REGION;

  if (!bucket || !region) {
    if (result?.url) {
      return { url: result.url, key: null };
    }
    throw new Error('S3 is required to persist staged images for this provider');
  }

  const { buffer, contentType } = await loadOutputBuffer(result);
  const ext = contentType.includes('jpeg') ? 'jpg' : (contentType.includes('webp') ? 'webp' : 'png');
  const key = [
    'temp-uploads',
    'real-estate',
    slugify(sessionId, 'session'),
    'staged',
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${slugify(shot?.roomLabel || shot?.imageName || 'room')}.${ext}`,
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

async function generateSingleStagedRoom({
  provider,
  shot,
  roomImage,
  propertyAnalysis,
  avatarImage,
  avatarAnalysis,
  aspectRatio,
}) {
  const promptText = buildStagingPrompt({ shot, propertyAnalysis, avatarAnalysis });
  const normalizedProvider = normalizeProvider(provider);

  if (normalizedProvider === 'gpt-image-2/edit') {
    const result = await generateRealEstateFalOpenAIImage({
      promptText,
      imageUrls: [roomImage.url, avatarImage.url],
      textModel: 'openai/gpt-image-2',
      imageSize: 'auto',
      quality: 'high',
      outputFormat: 'png',
    });
    try {
      console.log('[real-estate/stage-images] fal-gpt-image-2 output', {
        shotId: shot?.id || null,
        imageName: roomImage?.name || shot?.imageName || null,
        provider: 'gpt-image-2/edit',
        requestId: result?.requestId || null,
        model: result?.model || null,
        outputUrl: result?.url || result?.imageUrl || null,
      });
    } catch {}
    return {
      ...result,
      provider: 'gpt-image-2/edit',
      promptText,
    };
  }

  const backend = normalizedProvider === 'nano_pro_replicate'
    ? NANO_BACKENDS.REPLICATE
    : NANO_BACKENDS.GOOGLE;
  const nano = getNanoProvider({ backend, variant: NANO_VARIANTS.PRO });
  const result = await nano.composite({
    baseImageUrl: roomImage.url,
    productImageUrl: avatarImage.url,
    aspectRatio,
    promptJson: promptText,
    resolution: '1K',
  });
  try {
    console.log('[real-estate/stage-images] nano output', {
      shotId: shot?.id || null,
      imageName: roomImage?.name || shot?.imageName || null,
      provider: normalizedProvider,
      outputUrl: result?.url || null,
      hasDataUrl: !!result?.dataUrl,
      hasB64: !!result?.b64,
    });
  } catch {}

  return {
    ...result,
    provider: normalizedProvider,
    promptText,
    revisedPrompt: null,
  };
}

export async function stageRealEstateRooms({
  sessionId,
  provider,
  avatarImage,
  propertyImages,
  analysis,
  shots,
  aspectRatio,
}) {
  if (!avatarImage?.url) {
    throw new Error('avatarImage is required');
  }

  if (!Array.isArray(propertyImages) || !propertyImages.length) {
    throw new Error('propertyImages are required');
  }

  const shotList = Array.isArray(shots) ? shots.filter(Boolean) : [];
  if (!shotList.length) {
    throw new Error('shots are required');
  }

  const roomById = new Map(propertyImages.map((image) => [image.id, image]));
  const roomByName = new Map(propertyImages.map((image) => [image.name, image]));
  const propertyByName = new Map(
    (Array.isArray(analysis?.properties) ? analysis.properties : []).map((item) => [item.imageName, item])
  );

  const stagedImages = [];
  for (const shot of shotList) {
    const roomImage = roomById.get(shot.imageId) || roomByName.get(shot.imageName);
    if (!roomImage?.url) {
      throw new Error(`No room image found for shot ${shot.id || shot.imageName}`);
    }

    const propertyAnalysis = propertyByName.get(roomImage.name) || propertyByName.get(shot.imageName) || null;
    const generated = await generateSingleStagedRoom({
      provider,
      shot,
      roomImage,
      propertyAnalysis,
      avatarImage,
      avatarAnalysis: analysis?.avatar || null,
      aspectRatio,
    });

    const uploaded = await uploadStagedImage({
      sessionId,
      shot,
      result: generated,
    });
    try {
      console.log('[real-estate/stage-images] uploaded staged image', {
        shotId: shot?.id || null,
        roomLabel: shot?.roomLabel || null,
        sourceImageId: roomImage?.id || null,
        generatedProvider: generated?.provider || null,
        generatedModel: generated?.model || null,
        generatedRequestId: generated?.requestId || null,
        uploadedKey: uploaded?.key || null,
        uploadedUrl: uploaded?.url || null,
      });
    } catch {}

    stagedImages.push({
      id: `staged-${shot.id}`,
      shotId: shot.id,
      sourceImageId: roomImage.id,
      name: `${slugify(shot.roomLabel || roomImage.name, 'room')}.png`,
      roomLabel: shot.roomLabel,
      url: uploaded.url,
      key: uploaded.key,
      provider: generated.provider,
      revisedPrompt: generated.revisedPrompt || null,
    });
  }

  return stagedImages;
}
