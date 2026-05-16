import { fal } from '@fal-ai/client';

const DEFAULT_SEEDANCE2_MODEL = 'bytedance/seedance-2.0/fast/image-to-video';

function resolveVideoUrl(result) {
  try {
    const data = result?.data || result;
    if (data?.video?.url) return data.video.url;
    if (data?.video?.file?.url) return data.video.file.url;
    if (data?.video_url) return data.video_url;
  } catch {}
  return null;
}

export async function runFalSeedance2Video({
  model = DEFAULT_SEEDANCE2_MODEL,
  prompt,
  imageUrl,
  inputOverrides = {},
  env,
}) {
  if (String(process.env.MOCK_VIDEO_GENERATION || '').toLowerCase() === 'true') {
    return {
      url: process.env.MOCK_VIDEO_URL || 'https://example.com/mock.mp4',
      provider: 'fal',
      model,
      requestId: null,
    };
  }

  const falKey = env?.FAL_API_KEY || env?.FAL_KEY || process.env.FAL_API_KEY || process.env.FAL_KEY;
  if (!falKey) throw new Error('FAL_API_KEY is not set');
  if (!imageUrl) throw new Error('Seedance 2 requires an input image URL');

  fal.config({ credentials: falKey });

  const input = {
    ...(inputOverrides && typeof inputOverrides === 'object' ? inputOverrides : {}),
    prompt: String(prompt || '').trim() || String(inputOverrides?.prompt || '').trim() || 'Creator speaks naturally to camera.',
    image_url: String(imageUrl).trim(),
  };

  console.log('[fal-seedance2] start', {
    model,
    hasImage: !!input.image_url,
    inputKeys: Object.keys(input),
    promptPreview: String(input.prompt || '').slice(0, 180),
  });

  const output = await fal.subscribe(model, {
    input,
    logs: true,
    onQueueUpdate: (update) => {
      if (update?.status === 'IN_PROGRESS') {
        const messages = Array.isArray(update?.logs)
          ? update.logs.map((log) => String(log?.message || '').trim()).filter(Boolean)
          : [];
        console.log('[fal-seedance2] queue', {
          model,
          status: update?.status || 'IN_PROGRESS',
          messages,
        });
      }
    },
  });

  const url = resolveVideoUrl(output);
  if (!url) throw new Error('Seedance 2 returned no video URL');

  console.log('[fal-seedance2] done', {
    model,
    hasUrl: !!url,
    requestId: output?.requestId || null,
  });

  return {
    url,
    provider: 'fal',
    model,
    requestId: output?.requestId || null,
  };
}
