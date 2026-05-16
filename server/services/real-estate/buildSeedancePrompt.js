import 'server-only';

function asString(value, fallback = '') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

export function buildRealEstateSeedancePrompt({
  script,
  shots,
  stagedImages,
  analysis,
  aspectRatio,
} = {}) {
  const shotList = Array.isArray(shots) ? shots : [];
  const stagedList = Array.isArray(stagedImages) ? stagedImages : [];
  const avatar = analysis?.avatar || null;
  const imageByShotId = new Map(stagedList.map((image) => [image.shotId, image]));

  const shotDirectives = shotList.map((shot, index) => {
    const imageRef = `@Image${index + 1}`;
    const staged = imageByShotId.get(shot.id) || stagedList[index] || null;
    const roomLabel = asString(shot.roomLabel, `Room ${index + 1}`);
    const spokenText = asString(shot.spokenText, 'Deliver a short line about the room.');
    const visualDirection = asString(
      shot.visualDirection,
      'The realtor stands naturally in the room, facing camera, with subtle conversational gestures only.'
    );
    const gestureDirection = asString(
      shot.gestureDirection,
      'Keep movement minimal. No walking, no stepping across the room, no dramatic body turns.'
    );
    const appearance = asString(avatar?.appearanceSummary);
    const clothing = asString(avatar?.clothingSummary);

    return [
      `Shot ${index + 1} uses ${imageRef}${staged?.roomLabel ? ` for the ${staged.roomLabel}` : ` for ${roomLabel}`}.`,
      `Timing: ${shot.startSec}s to ${shot.endSec}s.`,
      `${visualDirection}`,
      `${gestureDirection}`,
      appearance ? `Preserve the realtor's identity and appearance: ${appearance}.` : '',
      clothing ? `Preserve wardrobe continuity: ${clothing}.` : '',
      `This shot corresponds to the spoken line from @Audio1: "${spokenText}"`,
    ].filter(Boolean).join(' ');
  });

  const totalShots = shotDirectives.length;
  const finalScript = asString(script?.text, shotList.map((shot) => shot.spokenText).join(' '));

  return [
    'Create a polished real-estate presenter video from the supplied staged room images and the supplied narration audio.',
    'Use @Audio1 as the timing and speech reference for the full video. Prioritize tight lip-sync and natural mouth movement that follows the narration.',
    'The same realtor appears consistently in every image. Preserve identity, clothing, room layout, architecture, and furnishings across the whole video.',
    'The realtor must remain planted in place in each room. Do not show walking, entering, exiting, crossing the room, or changing rooms within a shot.',
    'Motion should be minimal and natural: subtle hand gestures, slight head movement, light posture shifts, and realistic facial expression while speaking.',
    'Keep the camera behavior restrained and premium. No chaotic motion, no dramatic push-ins, no unrealistic body movement, and no scene hallucinations.',
    `Aspect ratio target: ${aspectRatio || '16:9'}. Total duration target: 15 seconds. Total staged images: ${totalShots}.`,
    `Narration script: "${finalScript}"`,
    ...shotDirectives,
  ].join('\n\n');
}
