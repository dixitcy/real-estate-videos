import 'server-only';

import OpenAI from 'openai';
import { compactText } from '@/lib/real-estate/shared.js';
import { buildRealEstateSeedancePrompt, getTalkingShotSeedanceBaseInstructions } from '@/server/services/real-estate/seedancePrompts.js';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const TALKING_PROMPT_MODEL = String(
  process.env.REAL_ESTATE_TALKING_PROMPT_MODEL
  || process.env.REAL_ESTATE_ANALYZE_MODEL
  || process.env.OPENAI_VISION_MODEL
  || 'gpt-4.1-mini'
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

function normalizeConfidence(value) {
  const normalized = asString(value).toLowerCase();
  if (['low', 'medium', 'high'].includes(normalized)) return normalized;
  return 'low';
}

export function buildFallbackTalkingShotPromptPlan({ shot, propertyAnalysis }) {
  const spokenFocus = compactText(
    shot?.realEstate?.spokenFocus
    || propertyAnalysis?.narrationFocus
    || propertyAnalysis?.roomType
    || shot?.realEstate?.roomImage?.name
    || 'the room highlight',
    240
  ) || 'the room highlight';
  const speechIntent = compactText(shot?.realEstate?.speechIntent || 'present', 120) || 'present';
  const gestureIntent = compactText(shot?.realEstate?.gestureIntent || 'present', 120) || 'present';
  const fallback = {
    spokenFocus,
    speechIntent,
    poseConstraints: {
      framing: 'unknown',
      presenterPlacement: 'unknown',
      visibleArms: 'unknown',
      guidance: 'Keep delivery direct to camera with restrained emphasis and no directional pointing unless the target is obvious in frame.',
    },
    visualTarget: {
      label: spokenFocus,
      frameRegion: 'unspecified',
      relativeDepth: 'unspecified',
      confidence: 'low',
      rationale: 'Target localization was unavailable, so keep gestures minimal and non-directional.',
    },
    gesturePlan: {
      style: gestureIntent === 'invite' ? 'subtle inviting gesture' : 'minimal presenting emphasis',
      handUsage: 'keep hands close to the torso with small controlled movement',
      emphasisMoment: 'only while referencing the key feature',
      prohibitedMotion: 'use wide directional pointing or move out of position',
      guidance: 'Deliver the line directly to camera with restrained emphasis and no strong directional pointing.',
    },
  };
  return {
    ...fallback,
    seedancePrompt: buildRealEstateSeedancePrompt({ shot, propertyAnalysis, promptPlan: fallback }),
  };
}

function normalizePromptPlanResult({ raw = {}, shot, propertyAnalysis }) {
  const fallback = buildFallbackTalkingShotPromptPlan({ shot, propertyAnalysis });
  const plan = {
    spokenFocus: asString(raw?.spokenFocus, fallback.spokenFocus),
    speechIntent: asString(raw?.speechIntent, fallback.speechIntent),
    poseConstraints: {
      framing: asString(raw?.poseConstraints?.framing, fallback.poseConstraints.framing),
      presenterPlacement: asString(raw?.poseConstraints?.presenterPlacement, fallback.poseConstraints.presenterPlacement),
      visibleArms: asString(raw?.poseConstraints?.visibleArms, fallback.poseConstraints.visibleArms),
      eyeLine: asString(raw?.poseConstraints?.eyeLine, ''),
      mobilityConstraints: asStringArray(raw?.poseConstraints?.mobilityConstraints),
      guidance: asString(raw?.poseConstraints?.guidance, fallback.poseConstraints.guidance),
    },
    visualTarget: {
      label: asString(raw?.visualTarget?.label, fallback.visualTarget.label),
      frameRegion: asString(raw?.visualTarget?.frameRegion, fallback.visualTarget.frameRegion),
      relativeDepth: asString(raw?.visualTarget?.relativeDepth, fallback.visualTarget.relativeDepth),
      confidence: normalizeConfidence(raw?.visualTarget?.confidence),
      rationale: asString(raw?.visualTarget?.rationale, fallback.visualTarget.rationale),
    },
    gesturePlan: {
      style: asString(raw?.gesturePlan?.style, fallback.gesturePlan.style),
      handUsage: asString(raw?.gesturePlan?.handUsage, fallback.gesturePlan.handUsage),
      emphasisMoment: asString(raw?.gesturePlan?.emphasisMoment, fallback.gesturePlan.emphasisMoment),
      prohibitedMotion: asString(raw?.gesturePlan?.prohibitedMotion, fallback.gesturePlan.prohibitedMotion),
      guidance: asString(raw?.gesturePlan?.guidance, fallback.gesturePlan.guidance),
    },
  };
  const seedancePrompt = asString(raw?.seedancePrompt, '');
  return {
    ...plan,
    seedancePrompt: seedancePrompt || buildRealEstateSeedancePrompt({ shot, propertyAnalysis, promptPlan: plan }),
  };
}

export async function planTalkingShotPrompts({ shots = [] } = {}) {
  const talkingShots = (Array.isArray(shots) ? shots : [])
    .filter((entry) => entry?.shot && entry?.stagedImage?.url)
    .filter((entry) => String(entry?.shot?.realEstate?.shotType || '').trim() === 'talking_room');

  if (!talkingShots.length) {
    return { promptPlans: [], model: null, fallbackUsed: false };
  }

  if (!process.env.OPENAI_API_KEY) {
    return {
      promptPlans: talkingShots.map((entry) => ({
        shotId: entry.shot.id,
        promptPlan: buildFallbackTalkingShotPromptPlan({
          shot: entry.shot,
          propertyAnalysis: entry.propertyAnalysis,
        }),
      })),
      model: null,
      fallbackUsed: true,
    };
  }

  const descriptors = talkingShots.map((entry, index) => ({
    imageSlot: index + 1,
    shotId: entry.shot.id,
    roomLabel: compactText(entry.propertyAnalysis?.roomType || entry.shot?.realEstate?.roomImage?.name || '', 160),
    spokenLine: compactText(entry.shot?.realEstate?.spokenText || '', 2000),
    spokenFocus: compactText(entry.shot?.realEstate?.spokenFocus || '', 240),
    speechIntent: compactText(entry.shot?.realEstate?.speechIntent || '', 120),
    gestureIntent: compactText(entry.shot?.realEstate?.gestureIntent || '', 120),
    roomDescription: compactText(entry.propertyAnalysis?.description || '', 400),
    sellingPoints: Array.isArray(entry.propertyAnalysis?.sellingPoints) ? entry.propertyAnalysis.sellingPoints.slice(0, 3) : [],
    cameraAngle: compactText(entry.propertyAnalysis?.cameraAngle || '', 120),
    speakerPlacementHint: compactText(entry.propertyAnalysis?.speakerPlacementHint || '', 240),
    stagingConstraints: Array.isArray(entry.propertyAnalysis?.stagingConstraints) ? entry.propertyAnalysis.stagingConstraints.slice(0, 4) : [],
    basePromptContract: getTalkingShotSeedanceBaseInstructions({
      shot: entry.shot,
      propertyAnalysis: entry.propertyAnalysis,
    }),
  }));

  const system = [
    'You plan muted talking-shot prompts for a real-estate presenter video workflow.',
    'You will receive one staged image per shot and structured shot metadata.',
    'Return strict JSON with the shape:',
    '{"shots":[{"shotId":string,"spokenFocus":string,"speechIntent":string,"poseConstraints":{"framing":string,"presenterPlacement":string,"visibleArms":string,"eyeLine":string,"mobilityConstraints":string[],"guidance":string},"visualTarget":{"label":string,"frameRegion":string,"relativeDepth":string,"confidence":"low"|"medium"|"high","rationale":string},"gesturePlan":{"style":string,"handUsage":string,"emphasisMoment":string,"prohibitedMotion":string,"guidance":string},"seedancePrompt":string}]}',
    'Goals:',
    '- Keep the current Seedance base constraints intact by incorporating the provided basePromptContract.',
    '- The clip is muted and intended for downstream lipsync.',
    '- The presenter should appear to be naturally saying the exact line.',
    '- Make gestures referential to the feature being discussed when that feature can be localized in frame.',
    '- If target localization is uncertain, keep gestures minimal and non-directional.',
    '- Do not invent walking, scene changes, or aggressive camera movement.',
  ].join(' ');

  const text = [
    'Plan one prompt per staged talking shot.',
    'Images appear in the same order as these descriptors.',
    JSON.stringify({ shots: descriptors }, null, 2),
  ].join('\n\n');

  const userContent = [
    { type: 'text', text },
    ...talkingShots.map((entry) => ({
      type: 'image_url',
      image_url: { url: entry.stagedImage.url, detail: 'low' },
    })),
  ];

  try {
    const completion = await openai.chat.completions.create({
      model: TALKING_PROMPT_MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userContent },
      ],
    });

    const parsed = parseJson(completion?.choices?.[0]?.message?.content, {});
    const rawShots = Array.isArray(parsed?.shots) ? parsed.shots : [];
    const rawById = new Map(rawShots.map((item) => [asString(item?.shotId), item]));

    return {
      promptPlans: talkingShots.map((entry) => ({
        shotId: entry.shot.id,
        promptPlan: normalizePromptPlanResult({
          raw: rawById.get(entry.shot.id) || {},
          shot: entry.shot,
          propertyAnalysis: entry.propertyAnalysis,
        }),
      })),
      model: TALKING_PROMPT_MODEL,
      fallbackUsed: false,
    };
  } catch (error) {
    console.warn('[real-estate/talking-prompt-planner] fallback', error);
    return {
      promptPlans: talkingShots.map((entry) => ({
        shotId: entry.shot.id,
        promptPlan: buildFallbackTalkingShotPromptPlan({
          shot: entry.shot,
          propertyAnalysis: entry.propertyAnalysis,
        }),
      })),
      model: TALKING_PROMPT_MODEL,
      fallbackUsed: true,
    };
  }
}

