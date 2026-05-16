import 'server-only';

import OpenAI from 'openai';
import { normalizeRealEstateMaxShots, REAL_ESTATE_DEFAULT_MAX_SHOTS } from '@/lib/real-estate/shared.js';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const COMPOSE_MODEL = String(
  process.env.REAL_ESTATE_COMPOSE_MODEL ||
  process.env.OPENAI_TEXT_MODEL ||
  'gpt-4.1'
).trim();

function parseJson(content, fallback = {}) {
  try {
    return JSON.parse(content || '{}');
  } catch {
    return fallback;
  }
}

function asString(value, fallback = '') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function asStringArray(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
}

function normalizeShot(rawShot, fallbackIndex = 0) {
  const startSec = Number(rawShot?.startSec);
  const endSec = Number(rawShot?.endSec);
  return {
    id: asString(rawShot?.id, `shot-${fallbackIndex + 1}`),
    imageId: asString(rawShot?.imageId, ''),
    imageName: asString(rawShot?.imageName, `room-${fallbackIndex + 1}.jpg`),
    roomLabel: asString(rawShot?.roomLabel, 'Room'),
    startSec: Number.isFinite(startSec) ? startSec : fallbackIndex * 3,
    endSec: Number.isFinite(endSec) ? endSec : (fallbackIndex + 1) * 3,
    spokenText: asString(rawShot?.spokenText, ''),
    visualDirection: asString(rawShot?.visualDirection, 'The realtor stands naturally in the room and gestures subtly while speaking.'),
    gestureDirection: asString(rawShot?.gestureDirection, 'Subtle hand gestures only. Stay planted in place.'),
  };
}

function buildFallbackComposition({ analysis, propertyImages, maxShots = REAL_ESTATE_DEFAULT_MAX_SHOTS }) {
  const properties = Array.isArray(analysis?.properties) ? analysis.properties : [];
  const imageByName = new Map(propertyImages.map((image) => [image.name, image]));
  const usable = properties.slice(0, Math.max(1, Math.min(normalizeRealEstateMaxShots(maxShots), properties.length)));
  const durationPerShot = usable.length ? 15 / usable.length : 15;

  const shots = usable.map((item, index) => {
    const startSec = Number((index * durationPerShot).toFixed(2));
    const endSec = Number(((index + 1) * durationPerShot).toFixed(2));
    const sourceImage = imageByName.get(item.imageName);
    const sellingLine = (item.sellingPoints || []).slice(0, 2).join(', ');
    return {
      id: `shot-${index + 1}`,
      imageId: sourceImage?.id || '',
      imageName: item.imageName,
      roomLabel: item.roomType || `Room ${index + 1}`,
      startSec,
      endSec,
      spokenText: `${item.roomType || 'This space'} offers ${item.narrationFocus || item.description || 'a strong highlight'}, with ${sellingLine || 'details that make the home feel inviting'}.`,
      visualDirection: 'The realtor stands naturally in frame, facing camera, with only subtle gestures and no walking.',
      gestureDirection: 'Keep movement minimal and conversational.',
    };
  });

  const scriptText = shots.map((shot) => shot.spokenText).join(' ');
  const promptLines = shots.map((shot, index) => (
    `Shot ${index + 1}: Use ${shot.imageName}. Realtor stands in place, faces camera naturally, gestures subtly, and says: "${shot.spokenText}"`
  ));

  return {
    script: {
      text: scriptText,
      durationSec: 15,
    },
    shots,
    seedancePromptOutline: promptLines.join('\n'),
    notes: [],
  };
}

export async function composeRealEstateScript({ analysis, propertyImages, brief, aspectRatio, maxShots = REAL_ESTATE_DEFAULT_MAX_SHOTS }) {
  const normalizedMaxShots = normalizeRealEstateMaxShots(maxShots);
  if (!process.env.OPENAI_API_KEY) {
    return buildFallbackComposition({ analysis, propertyImages, maxShots: normalizedMaxShots });
  }

  const briefText = asString(brief);
  const avatar = analysis?.avatar || null;
  const properties = Array.isArray(analysis?.properties) ? analysis.properties : [];
  const propertyImagesByName = Object.fromEntries(propertyImages.map((image) => [image.name, image]));

  const system = [
    'You create a 15 second realtor-led short-form property video script from structured room analysis.',
    'Return strict JSON with keys:',
    '{"script":{"text":string,"durationSec":number},"shots":[{"id":string,"imageName":string,"roomLabel":string,"startSec":number,"endSec":number,"spokenText":string,"visualDirection":string,"gestureDirection":string}],"seedancePromptOutline":string,"notes":string[]}.',
    'Rules:',
    '- Total duration must be exactly 15 seconds.',
    `- Use up to ${normalizedMaxShots} shots from the provided room images.`,
    '- Each shot must map to one uploaded room image by imageName.',
    '- The realtor never walks. They stand in place, face camera naturally, and only gesture subtly.',
    '- Spoken text should sound like a polished real-estate walkthrough, not generic ad copy.',
    '- visualDirection and gestureDirection must reinforce the no-walking constraint.',
  ].join(' ');

  const userPayload = {
    brief: briefText || null,
    aspectRatio,
    maxShots: normalizedMaxShots,
    avatar,
    briefAnalysis: analysis?.brief || null,
    properties,
  };

  const completion = await openai.chat.completions.create({
    model: COMPOSE_MODEL,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: `Compose the script and room shots from this JSON:\n${JSON.stringify(userPayload, null, 2)}`,
      },
    ],
  });

  const parsed = parseJson(completion.choices?.[0]?.message?.content, {});
  const rawShots = Array.isArray(parsed?.shots) ? parsed.shots : [];
  if (!rawShots.length) {
    return buildFallbackComposition({ analysis, propertyImages, maxShots: normalizedMaxShots });
  }

  const shots = rawShots.slice(0, normalizedMaxShots).map((rawShot, index) => {
    const normalized = normalizeShot(rawShot, index);
    const image = propertyImagesByName[normalized.imageName];
    return {
      ...normalized,
      imageId: image?.id || normalized.imageId || '',
      imageName: image?.name || normalized.imageName,
    };
  });

  return {
    script: {
      text: asString(parsed?.script?.text, shots.map((shot) => shot.spokenText).join(' ')),
      durationSec: 15,
    },
    shots,
    seedancePromptOutline: asString(
      parsed?.seedancePromptOutline,
      shots.map((shot, index) => (
        `Shot ${index + 1}: Use ${shot.imageName}. Realtor stands in place, faces camera naturally, gestures subtly, and says: "${shot.spokenText}"`
      )).join('\n')
    ),
    notes: asStringArray(parsed?.notes),
    model: COMPOSE_MODEL,
  };
}
