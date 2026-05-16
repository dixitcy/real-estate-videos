import { fal } from '@fal-ai/client';

const DEFAULT_SYNC_LIPSYNC_MODEL = 'fal-ai/sync-lipsync/v3';

function resolveVideoUrl(result) {
  try {
    const data = result?.data || result;
    if (data?.video?.url) return data.video.url;
    if (data?.video?.file?.url) return data.video.file.url;
    if (data?.video_url) return data.video_url;
  } catch {}
  return null;
}

export async function runFalSyncLipsync({
  model = DEFAULT_SYNC_LIPSYNC_MODEL,
  videoUrl,
  audioUrl,
  syncMode = 'cut_off',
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
  if (!videoUrl) throw new Error('Sync Lipsync requires an input video URL');
  if (!audioUrl) throw new Error('Sync Lipsync requires an input audio URL');

  fal.config({ credentials: falKey });

  const input = {
    video_url: String(videoUrl).trim(),
    audio_url: String(audioUrl).trim(),
    sync_mode: String(syncMode || 'cut_off').trim() || 'cut_off',
  };

  console.log('[fal-sync-lipsync] start', {
    model,
    syncMode: input.sync_mode,
    hasVideo: !!input.video_url,
    hasAudio: !!input.audio_url,
  });

  const output = await fal.subscribe(model, {
    input,
    logs: true,
    onQueueUpdate: (update) => {
      if (update?.status === 'IN_PROGRESS') {
        const messages = Array.isArray(update?.logs)
          ? update.logs.map((log) => String(log?.message || '').trim()).filter(Boolean)
          : [];
        console.log('[fal-sync-lipsync] queue', {
          model,
          status: update?.status || 'IN_PROGRESS',
          messages,
        });
      }
    },
  });

  const url = resolveVideoUrl(output);
  if (!url) throw new Error('Sync Lipsync returned no video URL');

  console.log('[fal-sync-lipsync] done', {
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
