import 'server-only';

import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const ANALYZE_MODEL = String(
  process.env.REAL_ESTATE_ANALYZE_MODEL ||
  process.env.OPENAI_VISION_MODEL ||
  'gpt-4.1-mini'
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

async function runStructuredVisionPrompt({ system, userContent }) {
  const completion = await openai.chat.completions.create({
    model: ANALYZE_MODEL,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
  });

  return parseJson(completion.choices?.[0]?.message?.content, {});
}

export async function analyzeAvatarImage({ imageUrl, imageName, brief }) {
  const system = [
    'You analyze a realtor avatar image for later room compositing and talking-head style narration.',
    'Return strict JSON with keys:',
    '{"imageName": string, "appearanceSummary": string, "clothingSummary": string, "presenterStyle": string, "framingNotes": string, "stagingGuidance": string[], "continuityNotes": string[]}.',
    'Keep each field concise and production-usable.',
    'Focus on identity preservation, clothing continuity, realism, and how naturally this person can be placed inside room photos.',
  ].join(' ');

  const briefText = asString(brief);
  const userContent = [
    {
      type: 'text',
      text: [
        `Analyze this avatar image for a real-estate presenter workflow.`,
        `Image name: ${imageName}.`,
        briefText ? `Optional user brief: ${briefText}` : 'No user brief was provided.',
      ].join(' '),
    },
    {
      type: 'image_url',
      image_url: { url: imageUrl, detail: 'low' },
    },
  ];

  const raw = await runStructuredVisionPrompt({ system, userContent });
  return {
    imageName,
    appearanceSummary: asString(raw?.appearanceSummary, 'Professional presenter suitable for indoor staging.'),
    clothingSummary: asString(raw?.clothingSummary, 'Clothing details unavailable.'),
    presenterStyle: asString(raw?.presenterStyle, 'Warm and credible realtor presentation style.'),
    framingNotes: asString(raw?.framingNotes, 'Preserve face, scale, and natural body proportions when compositing.'),
    stagingGuidance: asStringArray(raw?.stagingGuidance),
    continuityNotes: asStringArray(raw?.continuityNotes),
  };
}

export async function analyzePropertyImage({ imageUrl, imageName, brief }) {
  const system = [
    'You analyze a real-estate property image for short-form video narration and avatar staging.',
    'Return strict JSON with keys:',
    '{"imageName": string, "roomType": string, "description": string, "sellingPoints": string[], "cameraAngle": string, "speakerPlacementHint": string, "stagingConstraints": string[], "narrationFocus": string}.',
    'Keep the output concise, concrete, and tied to what is actually visible in the image.',
    'speakerPlacementHint should describe where a realtor can stand without blocking the key room details.',
  ].join(' ');

  const briefText = asString(brief);
  const userContent = [
    {
      type: 'text',
      text: [
        `Analyze this property image for a 15 second realtor-led video.`,
        `Image name: ${imageName}.`,
        briefText ? `Optional user brief: ${briefText}` : 'No user brief was provided.',
      ].join(' '),
    },
    {
      type: 'image_url',
      image_url: { url: imageUrl, detail: 'low' },
    },
  ];

  const raw = await runStructuredVisionPrompt({ system, userContent });
  return {
    imageName,
    roomType: asString(raw?.roomType, 'room'),
    description: asString(raw?.description, 'A room suitable for inclusion in the property walkthrough.'),
    sellingPoints: asStringArray(raw?.sellingPoints),
    cameraAngle: asString(raw?.cameraAngle, 'Eye-level interior photo'),
    speakerPlacementHint: asString(raw?.speakerPlacementHint, 'Place the realtor near the visual edge without blocking the main focal point.'),
    stagingConstraints: asStringArray(raw?.stagingConstraints),
    narrationFocus: asString(raw?.narrationFocus, 'Highlight the strongest visible feature of the room.'),
  };
}

export async function analyzeBriefText({ brief, propertyImages }) {
  const trimmed = asString(brief);
  if (!trimmed) return null;

  const system = [
    'You analyze user briefs for a real-estate short-form video generation workflow.',
    'Return strict JSON with keys:',
    '{"summary": string, "tone": string, "mustMention": string[], "priorities": string[], "avoid": string[]}.',
    'Be concise and production-oriented.',
  ].join(' ');

  const userContent = [
    {
      type: 'text',
      text: [
        'Analyze this brief for a realtor-led 15 second property video.',
        `Property image count: ${propertyImages.length}.`,
        `Brief: ${trimmed}`,
      ].join(' '),
    },
  ];

  const raw = await runStructuredVisionPrompt({ system, userContent });
  return {
    summary: asString(raw?.summary, trimmed),
    tone: asString(raw?.tone, 'clear and polished'),
    mustMention: asStringArray(raw?.mustMention),
    priorities: asStringArray(raw?.priorities),
    avoid: asStringArray(raw?.avoid),
  };
}

export async function analyzeRealEstateInputs({ avatarImage, propertyImages, brief }) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not configured');
  }

  if (!avatarImage?.url) {
    throw new Error('Avatar image is required');
  }

  if (!Array.isArray(propertyImages) || !propertyImages.length) {
    throw new Error('At least one property image is required');
  }

  const [avatar, properties, briefAnalysis] = await Promise.all([
    analyzeAvatarImage({
      imageUrl: avatarImage.url,
      imageName: avatarImage.name || 'avatar-image',
      brief,
    }),
    Promise.all(propertyImages.map((image) => analyzePropertyImage({
      imageUrl: image.url,
      imageName: image.name || image.id || 'property-image',
      brief,
    }))),
    analyzeBriefText({ brief, propertyImages }),
  ]);

  return {
    avatar,
    brief: briefAnalysis,
    properties,
    propertyByImageName: Object.fromEntries(
      properties.map((item) => [item.imageName, item])
    ),
    model: ANALYZE_MODEL,
  };
}
