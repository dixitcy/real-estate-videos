import 'server-only';

import AWS from '@/lib/aws-v3-compat';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';

const DEFAULT_VOICE_ID = String(
  process.env.REAL_ESTATE_ELEVENLABS_VOICE_ID ||
  'FGY2WhTYpPnrIDTdsKH5'
).trim();
const DEFAULT_MODEL_ID = String(
  process.env.REAL_ESTATE_ELEVENLABS_MODEL ||
  'eleven_multilingual_v2'
).trim();

function slugify(value, fallback = 'session') {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

async function toNodeBuffer(audio) {
  try {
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
    if (typeof audio === 'string' && /^https?:\/\//.test(audio)) {
      const response = await fetch(audio);
      if (!response.ok) throw new Error(`Failed to fetch audio output (${response.status})`);
      return Buffer.from(await response.arrayBuffer());
    }
    return null;
  } catch (error) {
    console.warn('[real-estate/voiceover] toNodeBuffer failed', error?.message || error);
    return null;
  }
}

async function uploadAudioBuffer({ buffer, sessionId }) {
  const bucket = process.env.S3_BUCKET || process.env.BUCKET_NAME;
  const region = process.env.S3_REGION || process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!bucket || !region || !accessKeyId || !secretAccessKey) {
    throw new Error('S3 is not configured for audio upload');
  }

  const key = [
    'temp-uploads',
    'real-estate',
    slugify(sessionId),
    'audio',
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.mp3`,
  ].join('/');

  const s3 = new AWS.S3({ region, accessKeyId, secretAccessKey });
  await s3.putObject({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: 'audio/mpeg',
    CacheControl: 'public, max-age=86400',
  }).promise();

  return {
    key,
    url: `https://${bucket}.s3.${region}.amazonaws.com/${key}`,
  };
}

export async function generateRealEstateVoiceover({
  sessionId,
  text,
  voiceId = DEFAULT_VOICE_ID,
  modelId = DEFAULT_MODEL_ID,
} = {}) {
  const scriptText = String(text || '').trim();
  if (!scriptText) {
    throw new Error('text is required');
  }
  if (!sessionId) {
    throw new Error('sessionId is required');
  }
  if (!process.env.ELEVENLABS_API_KEY) {
    throw new Error('ELEVENLABS_API_KEY is not configured');
  }

  const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });
  const audio = await client.textToSpeech.convert(voiceId, {
    text: scriptText,
    modelId,
    outputFormat: 'mp3_44100_128',
  });

  const buffer = await toNodeBuffer(audio);
  if (!buffer || !buffer.length) {
    throw new Error('Failed to synthesize voiceover audio');
  }

  const uploaded = await uploadAudioBuffer({ buffer, sessionId });
  return {
    url: uploaded.url,
    key: uploaded.key,
    provider: 'elevenlabs',
    voiceId,
    modelId,
  };
}
