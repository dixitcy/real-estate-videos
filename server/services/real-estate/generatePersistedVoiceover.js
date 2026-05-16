import 'server-only';

import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { uploadAudioBufferToS3 } from '@/lib/audio/voiceoverTimeline.js';

const DEFAULT_VOICE_ID = String(
  process.env.REAL_ESTATE_ELEVENLABS_VOICE_ID ||
  'FGY2WhTYpPnrIDTdsKH5'
).trim();
const DEFAULT_MODEL_ID = String(
  process.env.REAL_ESTATE_ELEVENLABS_MODEL ||
  'eleven_multilingual_v2'
).trim();

async function toNodeBuffer(audio) {
  if (!audio) return null;
  if (Buffer.isBuffer(audio)) return audio;
  if (audio instanceof Uint8Array) return Buffer.from(audio);
  if (audio.arrayBuffer && typeof audio.arrayBuffer === 'function') {
    const ab = await audio.arrayBuffer();
    return Buffer.from(ab);
  }
  if (audio.getReader && typeof audio.getReader === 'function') {
    const reader = audio.getReader();
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  if (audio.readable && typeof audio.on === 'function') {
    const chunks = [];
    await new Promise((resolve, reject) => {
      audio.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      audio.on('end', resolve);
      audio.on('error', reject);
    });
    return Buffer.concat(chunks);
  }
  return null;
}

export async function generatePersistedRealEstateVoiceover({
  projectId,
  lang,
  text,
  voiceId = DEFAULT_VOICE_ID,
  modelId = DEFAULT_MODEL_ID,
} = {}) {
  const scriptText = String(text || '').trim();
  if (!scriptText) throw new Error('text is required');
  if (!projectId || !lang) throw new Error('projectId and lang are required');
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is not configured');

  const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
  const audio = await client.textToSpeech.convert(voiceId, {
    text: scriptText,
    modelId,
    outputFormat: 'mp3_44100_128',
  });
  const buffer = await toNodeBuffer(audio);
  if (!buffer || !buffer.length) {
    throw new Error('Failed to synthesize persisted real-estate voiceover');
  }

  const uploaded = await uploadAudioBufferToS3({
    buffer,
    projectId,
    lang,
    keyPrefix: 'voiceover/master',
  });
  if (!uploaded?.url) {
    throw new Error('Failed to upload persisted real-estate voiceover');
  }

  return {
    url: uploaded.url,
    key: uploaded.key,
    provider: 'elevenlabs',
    voiceId,
    modelId,
  };
}

