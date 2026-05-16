import { fal } from '@fal-ai/client';

const DEFAULT_MODEL = 'bytedance/seedance-2.0/reference-to-video';

function resolveVideoUrl(result) {
  try {
    const data = result?.data || result;
    if (data?.video?.url) return data.video.url;
    if (data?.video?.file?.url) return data.video.file.url;
    if (data?.video_url) return data.video_url;
  } catch {}
  return null;
}

export async function runRealEstateSeedance2Reference({
  prompt,
  imageUrls,
  audioUrl,
  aspectRatio = '16:9',
  duration = '15',
  resolution = '720p',
  seed,
} = {}) {
  const falKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
  if (!falKey) throw new Error('FAL_API_KEY is not set');
  if (!prompt) throw new Error('prompt is required');

  const normalizedImages = Array.isArray(imageUrls)
    ? imageUrls.map((url) => String(url || '').trim()).filter(Boolean)
    : [];
  if (!normalizedImages.length) throw new Error('imageUrls are required');
  if (!audioUrl) throw new Error('audioUrl is required');

  fal.config({ credentials: falKey });

  const input = {
    prompt,
    image_urls: normalizedImages,
    audio_urls: [audioUrl],
    resolution,
    duration: String(duration || '15'),
    aspect_ratio: aspectRatio || '16:9',
    generate_audio: true,
    ...(Number.isInteger(seed) ? { seed } : {}),
  };

  const output = await fal.subscribe(DEFAULT_MODEL, {
    input,
    logs: false,
  });

  const url = resolveVideoUrl(output);
  if (!url) {
    throw new Error('Seedance 2 returned no video URL');
  }

  return {
    url,
    provider: 'fal:seedance-2-reference',
    model: DEFAULT_MODEL,
    requestId: output?.requestId || null,
    seed: output?.data?.seed ?? output?.seed ?? null,
  };
}
