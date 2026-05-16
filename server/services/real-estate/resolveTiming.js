import 'server-only';

import {
  REAL_ESTATE_DEFAULT_DURATION_SEC,
  REAL_ESTATE_SHOT_TYPES,
} from '@/lib/real-estate/shared.js';

function getShotTimingProfile(shotType = '') {
  switch (shotType) {
    case REAL_ESTATE_SHOT_TYPES.HERO_EXTERIOR:
      return { min: 1.1, ideal: 1.8, max: 3.4, weight: 1.3 };
    case REAL_ESTATE_SHOT_TYPES.HERO_OUTRO:
      return { min: 1.2, ideal: 2.1, max: 3.8, weight: 1.5 };
    case REAL_ESTATE_SHOT_TYPES.ACTION_ROOM:
    default:
      return { min: 0.9, ideal: 1.5, max: 2.8, weight: 1.1 };
  }
}

function roundSec(value) {
  return Number(Number(value || 0).toFixed(3));
}

function getActiveItemsBetween(sequenceItems = [], startIndex = 0, endIndex = -1) {
  if (endIndex < startIndex) return [];
  return sequenceItems
    .slice(startIndex, endIndex + 1)
    .filter((item) => item?.enabled !== false);
}

function getAdjacentTalkingBoundaryMidpoint(previousEndSec, nextStartSec) {
  const previousEnd = Number(previousEndSec);
  const nextStart = Number(nextStartSec);
  if (!Number.isFinite(previousEnd) || !Number.isFinite(nextStart) || nextStart <= previousEnd) {
    return null;
  }
  return roundSec(previousEnd + ((nextStart - previousEnd) / 2));
}

function buildAnchors(sequenceItems = [], talkingBlocks = []) {
  const blockById = new Map((Array.isArray(talkingBlocks) ? talkingBlocks : []).map((block) => [String(block?.id || '').trim(), block]));
  const anchors = [];
  for (let index = 0; index < sequenceItems.length; index += 1) {
    const item = sequenceItems[index];
    if (String(item?.shotType || '').trim() !== REAL_ESTATE_SHOT_TYPES.TALKING_ROOM) continue;
    const block = blockById.get(String(item?.sourceTalkingBlockId || '').trim()) || null;
    if (!block) {
      throw new Error(`Missing talking block for sequence item ${item?.id || '(unknown)'}`);
    }
    const startSec = Number(block?.startSec);
    const endSec = Number(block?.endSec);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
      throw new Error(`Talking block ${block?.id || '(unknown)'} is missing valid timing`);
    }
    anchors.push({
      sequenceItemId: item.id,
      talkingBlockId: block.id,
      sequenceIndex: index,
      speechStartSec: roundSec(startSec),
      speechEndSec: roundSec(endSec),
      startSec: roundSec(startSec),
      endSec: roundSec(endSec),
      boundaryMode: 'speech_anchor',
    });
  }
  return anchors;
}

function expandTalkingAnchors(sequenceItems = [], anchors = [], totalDurationSec = REAL_ESTATE_DEFAULT_DURATION_SEC) {
  if (!anchors.length) return anchors;

  const resolvedTotalDurationSec = roundSec(Math.max(Number(totalDurationSec || 0), anchors[anchors.length - 1]?.speechEndSec || 0));
  const expanded = anchors.map((anchor) => ({ ...anchor }));

  for (let index = 0; index < expanded.length; index += 1) {
    const current = expanded[index];
    const previous = expanded[index - 1] || null;
    const next = expanded[index + 1] || null;

    const activeBefore = previous
      ? getActiveItemsBetween(sequenceItems, previous.sequenceIndex + 1, current.sequenceIndex - 1)
      : getActiveItemsBetween(sequenceItems, 0, current.sequenceIndex - 1);
    const activeAfter = next
      ? getActiveItemsBetween(sequenceItems, current.sequenceIndex + 1, next.sequenceIndex - 1)
      : getActiveItemsBetween(sequenceItems, current.sequenceIndex + 1, sequenceItems.length - 1);

    if (!previous && !activeBefore.length) {
      current.startSec = 0;
      current.boundaryMode = 'extended_to_sequence_start';
    } else if (
      previous
      && !activeBefore.length
    ) {
      const midpoint = getAdjacentTalkingBoundaryMidpoint(previous.speechEndSec, current.speechStartSec);
      if (midpoint != null) {
        current.startSec = midpoint;
        current.boundaryMode = 'shared_midpoint_with_previous_talking';
      }
    }

    if (!next && !activeAfter.length) {
      current.endSec = resolvedTotalDurationSec;
      current.boundaryMode = current.boundaryMode === 'speech_anchor'
        ? 'extended_to_sequence_end'
        : `${current.boundaryMode}+extended_to_sequence_end`;
    } else if (
      next
      && !activeAfter.length
    ) {
      const midpoint = getAdjacentTalkingBoundaryMidpoint(current.speechEndSec, next.speechStartSec);
      if (midpoint != null) {
        current.endSec = midpoint;
        current.boundaryMode = current.boundaryMode === 'speech_anchor'
          ? 'shared_midpoint_with_next_talking'
          : `${current.boundaryMode}+shared_midpoint_with_next_talking`;
      }
    }

    if (current.endSec < current.startSec) {
      current.endSec = current.startSec;
    }
    current.startSec = roundSec(current.startSec);
    current.endSec = roundSec(current.endSec);
  }

  return expanded;
}

function buildGaps(sequenceItems = [], anchors = [], totalDurationSec = REAL_ESTATE_DEFAULT_DURATION_SEC) {
  if (!anchors.length) {
    return [{
      id: 'gap_1',
      notes: 'entire_sequence',
      startSec: 0,
      endSec: roundSec(totalDurationSec),
      durationSec: roundSec(totalDurationSec),
      itemIndexes: sequenceItems.map((_, index) => index),
    }];
  }

  const gaps = [];
  const firstAnchor = anchors[0];
  gaps.push({
    id: 'gap_1',
    notes: 'before_first_talking_block',
    startSec: 0,
    endSec: firstAnchor.startSec,
    durationSec: roundSec(Math.max(0, firstAnchor.startSec)),
    itemIndexes: Array.from({ length: firstAnchor.sequenceIndex }, (_, index) => index),
  });

  for (let index = 0; index < anchors.length - 1; index += 1) {
    const current = anchors[index];
    const next = anchors[index + 1];
    const startIndex = current.sequenceIndex + 1;
    const endIndex = next.sequenceIndex - 1;
    gaps.push({
      id: `gap_${gaps.length + 1}`,
      notes: 'between_talking_blocks',
      startSec: current.endSec,
      endSec: next.startSec,
      durationSec: roundSec(Math.max(0, next.startSec - current.endSec)),
      itemIndexes: endIndex >= startIndex
        ? Array.from({ length: endIndex - startIndex + 1 }, (_, offset) => startIndex + offset)
        : [],
    });
  }

  const lastAnchor = anchors[anchors.length - 1];
  gaps.push({
    id: `gap_${gaps.length + 1}`,
    notes: 'after_last_talking_block',
    startSec: lastAnchor.endSec,
    endSec: roundSec(Math.max(lastAnchor.endSec, totalDurationSec)),
    durationSec: roundSec(Math.max(0, totalDurationSec - lastAnchor.endSec)),
    itemIndexes: Array.from(
      { length: Math.max(0, sequenceItems.length - (lastAnchor.sequenceIndex + 1)) },
      (_, offset) => lastAnchor.sequenceIndex + 1 + offset
    ),
  });

  return gaps;
}

function allocateGap(gap, sequenceItems = []) {
  const activeItems = gap.itemIndexes
    .map((index) => ({ sequenceIndex: index, item: sequenceItems[index] }))
    .filter((entry) => entry.item?.enabled !== false);
  if (!activeItems.length) return [];

  const durationSec = Number(gap?.durationSec || 0);
  if (!(durationSec > 0)) {
    return activeItems.map(({ item }) => ({
      sequenceItemId: item.id,
      shotType: item.shotType,
      startSec: roundSec(gap.startSec),
      endSec: roundSec(gap.startSec),
      timingMode: 'omitted_from_gap',
      gapId: gap.id,
      durationSec: 0,
    }));
  }

  const profiles = activeItems.map(({ item }) => ({ item, ...getShotTimingProfile(item?.shotType) }));
  const totalMin = profiles.reduce((sum, profile) => sum + profile.min, 0);
  const totalWeight = profiles.reduce((sum, profile) => sum + profile.weight, 0) || 1;
  const baseDurations = profiles.map((profile) => (
    durationSec >= totalMin
      ? profile.min
      : durationSec * (profile.weight / totalWeight)
  ));
  let remaining = Math.max(0, durationSec - baseDurations.reduce((sum, value) => sum + value, 0));

  if (remaining > 0.0001) {
    let canGrow = true;
    while (remaining > 0.0001 && canGrow) {
      canGrow = false;
      for (let index = 0; index < profiles.length; index += 1) {
        const profile = profiles[index];
        const current = baseDurations[index];
        if (current >= profile.max) continue;
        const increment = Math.min(
          profile.max - current,
          remaining * (profile.weight / totalWeight),
          0.25
        );
        if (increment > 0.0001) {
          baseDurations[index] = current + increment;
          remaining -= increment;
          canGrow = true;
        }
      }
    }
  }

  let cursor = Number(gap.startSec || 0);
  return activeItems.map(({ item }, index) => {
    const rawDuration = Math.max(0, Number(baseDurations[index] || 0));
    const duration = rawDuration < 0.35 ? 0 : rawDuration;
    const startSec = roundSec(cursor);
    const endSec = roundSec(cursor + duration);
    cursor = endSec;
    return {
      sequenceItemId: item.id,
      shotType: item.shotType,
      startSec,
      endSec,
      durationSec: roundSec(Math.max(0, endSec - startSec)),
      timingMode: duration > 0 ? 'allocated_from_gap' : 'omitted_from_gap',
      gapId: gap.id,
    };
  });
}

export function resolveRealEstateSequenceTiming({
  sequenceItems = [],
  talkingBlocks = [],
  totalDurationSec = REAL_ESTATE_DEFAULT_DURATION_SEC,
} = {}) {
  const anchors = expandTalkingAnchors(
    sequenceItems,
    buildAnchors(sequenceItems, talkingBlocks),
    totalDurationSec
  );
  const resolvedTotalDurationSec = roundSec(Math.max(
    Number(totalDurationSec || 0),
    anchors.length ? anchors[anchors.length - 1].endSec : 0,
    REAL_ESTATE_DEFAULT_DURATION_SEC
  ));
  const gaps = buildGaps(sequenceItems, anchors, resolvedTotalDurationSec);
  const items = [];

  const anchorBySequenceId = new Map(anchors.map((anchor) => [anchor.sequenceItemId, anchor]));
  for (const item of sequenceItems) {
    const anchor = anchorBySequenceId.get(String(item?.id || ''));
    if (anchor) {
      items.push({
        sequenceItemId: item.id,
        shotType: item.shotType,
        startSec: anchor.startSec,
        endSec: anchor.endSec,
        durationSec: roundSec(Math.max(0, anchor.endSec - anchor.startSec)),
        timingMode: 'fixed_from_block',
        talkingBlockId: anchor.talkingBlockId,
        speechStartSec: anchor.speechStartSec,
        speechEndSec: anchor.speechEndSec,
        boundaryMode: anchor.boundaryMode || 'speech_anchor',
      });
    }
  }

  for (const gap of gaps) {
    items.push(...allocateGap(gap, sequenceItems));
  }

  const orderedItems = sequenceItems.map((item) => (
    items.find((entry) => String(entry?.sequenceItemId || '') === String(item?.id || '')) || {
      sequenceItemId: item.id,
      shotType: item.shotType,
      startSec: 0,
      endSec: 0,
      durationSec: 0,
      timingMode: 'missing',
    }
  ));

  return {
    status: 'resolved',
    mode: 'real_estate_gap_allocation_v1',
    totalDurationSec: resolvedTotalDurationSec,
    anchors,
    gaps: gaps.map((gap) => ({
      ...gap,
      itemIds: gap.itemIndexes.map((index) => sequenceItems[index]?.id).filter(Boolean),
    })),
    items: orderedItems,
    completedAt: Date.now(),
  };
}
