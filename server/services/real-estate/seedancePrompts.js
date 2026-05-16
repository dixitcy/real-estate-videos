import 'server-only';

import { compactText, REAL_ESTATE_SHOT_TYPES } from '@/lib/real-estate/shared.js';

function getRoomLabel({ shot, propertyAnalysis }) {
  return propertyAnalysis?.roomType || shot?.realEstate?.roomImage?.name || 'room';
}

function getFocus({ shot, propertyAnalysis }) {
  return compactText(
    shot?.realEstate?.spokenFocus
    || propertyAnalysis?.narrationFocus
    || propertyAnalysis?.description
    || 'the best feature of the space',
    240
  ) || 'the best feature of the space';
}

export function getTalkingShotSeedanceBaseInstructions({ shot, propertyAnalysis }) {
  const roomLabel = getRoomLabel({ shot, propertyAnalysis });
  const spokenLine = compactText(shot?.realEstate?.spokenText || '', 2000);
  const focus = getFocus({ shot, propertyAnalysis });
  return [
    `Create a social-native real-estate presenter source clip in the ${roomLabel}.`,
    'The realtor stands in place and faces the camera naturally.',
    'Use subtle professional gestures only.',
    'Keep shoulders stable and mouth visibility clear for downstream lipsync refinement.',
    `Visual focus: ${focus}.`,
    'No walking, no dramatic camera moves, and no exaggerated body movement.',
    'The clip must remain muted with no audible output.',
    spokenLine ? `The intended spoken line is exactly: "${spokenLine}"` : '',
  ].filter(Boolean);
}

function buildTalkingShotPromptFromPlan({ shot, propertyAnalysis, promptPlan }) {
  const baseInstructions = getTalkingShotSeedanceBaseInstructions({ shot, propertyAnalysis });
  const spokenFocus = compactText(
    promptPlan?.spokenFocus || shot?.realEstate?.spokenFocus || getFocus({ shot, propertyAnalysis }),
    240
  );
  const speechIntent = compactText(promptPlan?.speechIntent || shot?.realEstate?.speechIntent || 'present', 120);
  const visualTarget = promptPlan?.visualTarget && typeof promptPlan.visualTarget === 'object'
    ? promptPlan.visualTarget
    : null;
  const poseConstraints = promptPlan?.poseConstraints && typeof promptPlan.poseConstraints === 'object'
    ? promptPlan.poseConstraints
    : null;
  const gesturePlan = promptPlan?.gesturePlan && typeof promptPlan.gesturePlan === 'object'
    ? promptPlan.gesturePlan
    : null;

  const extra = [];
  if (speechIntent) {
    extra.push(`Delivery intent: ${speechIntent}.`);
  }
  if (spokenFocus) {
    extra.push(`The feature being discussed is ${spokenFocus}.`);
  }
  if (visualTarget?.label) {
    const targetRegion = compactText(visualTarget?.frameRegion || visualTarget?.position || '', 120);
    extra.push(targetRegion
      ? `When referring to ${visualTarget.label}, gesture subtly toward the ${targetRegion} of the frame.`
      : `When referring to ${visualTarget.label}, use a restrained presenting gesture toward that feature.`);
  }
  if (gesturePlan?.guidance) {
    extra.push(compactText(gesturePlan.guidance, 360));
  } else if (gesturePlan?.style) {
    extra.push(`Gesture style: ${compactText(gesturePlan.style, 120)}.`);
  }
  if (gesturePlan?.handUsage) {
    extra.push(`Hand usage: ${compactText(gesturePlan.handUsage, 120)}.`);
  }
  if (poseConstraints?.guidance) {
    extra.push(compactText(poseConstraints.guidance, 360));
  } else {
    const constraints = [];
    if (poseConstraints?.framing) constraints.push(`framing is ${compactText(poseConstraints.framing, 80)}`);
    if (poseConstraints?.presenterPlacement) constraints.push(`presenter is ${compactText(poseConstraints.presenterPlacement, 80)} in frame`);
    if (poseConstraints?.visibleArms) constraints.push(`visible arms: ${compactText(poseConstraints.visibleArms, 80)}`);
    if (constraints.length) extra.push(`Respect pose constraints: ${constraints.join(', ')}.`);
  }
  if (gesturePlan?.prohibitedMotion) {
    extra.push(`Do not ${compactText(gesturePlan.prohibitedMotion, 180)}.`);
  }

  return compactText([...baseInstructions, ...extra].join(' '), 4000);
}

export function buildRealEstateSeedancePrompt({ shot, propertyAnalysis, promptPlan = null }) {
  const shotType = String(shot?.realEstate?.shotType || '').trim();
  const roomLabel = getRoomLabel({ shot, propertyAnalysis });
  const focus = getFocus({ shot, propertyAnalysis });

  if (shotType === REAL_ESTATE_SHOT_TYPES.TALKING_ROOM) {
    if (compactText(promptPlan?.seedancePrompt || '', 4000)) {
      return compactText(promptPlan.seedancePrompt, 4000);
    }
    return buildTalkingShotPromptFromPlan({ shot, propertyAnalysis, promptPlan });
  }

  if (shotType === REAL_ESTATE_SHOT_TYPES.HERO_EXTERIOR) {
    return [
      'Create a polished establishing real-estate hero shot.',
      'The realtor stands confidently in the exterior scene with subtle motion only.',
      `Showcase ${focus}.`,
      'No spoken dialogue, no walking, and no dramatic motion.',
    ].join(' ');
  }

  if (shotType === REAL_ESTATE_SHOT_TYPES.HERO_OUTRO) {
    return [
      'Create a polished real-estate outro hero shot.',
      'The realtor remains mostly still while presenting the outdoor feature naturally.',
      `Highlight ${focus}.`,
      'No spoken dialogue, no walking, and no dramatic motion.',
    ].join(' ');
  }

  return [
    `Create a non-speaking real-estate action beat in the ${roomLabel}.`,
    'The realtor remains in the room and interacts subtly with the environment while staying believable.',
    `Highlight ${focus}.`,
    'No spoken dialogue and no large walk cycles.',
  ].join(' ');
}

