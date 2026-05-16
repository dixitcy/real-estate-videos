import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import AWS from '@/lib/aws-v3-compat';

const execFileAsync = promisify(execFile);

export function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') return false;
  return fallback;
}

export function detectExplicitPauseIntent(text) {
  const input = String(text || '');
  if (!input.trim()) return false;
  return /(?:\bvo\s*:|\(pause\)|\[pause\s*\d+(?:\.\d+)?\s*s?\]|\bsilence\b)/i.test(input);
}

export function parsePauseMsFromText(text) {
  const input = String(text || '');
  const match = input.match(/\[pause\s*(\d+(?:\.\d+)?)\s*s?\]/i);
  if (!match) return null;
  const sec = Number(match[1]);
  if (!Number.isFinite(sec) || sec <= 0) return null;
  return Math.round(sec * 1000);
}

function toNumber(value, fallback = null) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function coerceId(value, fallback) {
  const raw = String(value ?? '').trim();
  return raw || String(fallback);
}

function toStringArray(value) {
  return Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean) : [];
}

function normalizeGapPolicy(gapPolicy = {}) {
  const minGapMs = clampNumber(gapPolicy?.minGapMs ?? 350, 100, 5000);
  const maxGapMs = clampNumber(gapPolicy?.maxGapMs ?? 1800, minGapMs, 10000);
  return { minGapMs, maxGapMs };
}

function detectGapSource(rawSource) {
  const source = String(rawSource || '').trim().toLowerCase();
  if (source === 'explicit_marker') return 'explicit_marker';
  if (source === 'llm_hint') return 'llm_hint';
  if (source === 'policy_default') return 'policy_default';
  if (source === 'natural_bridge') return 'natural_bridge';
  return null;
}

const VALID_AUDIO_ROLES = new Set(['speech', 'gap', 'mixed']);
const VALID_MIXED_LAYOUTS = new Set(['speech_then_gap', 'gap_then_speech']);

function toNullableNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeShotAudioRole(rawRole) {
  const normalized = String(rawRole || '').trim().toLowerCase();
  return VALID_AUDIO_ROLES.has(normalized) ? normalized : null;
}

function normalizeMixedLayout(rawLayout) {
  const normalized = String(rawLayout || '').trim().toLowerCase();
  return VALID_MIXED_LAYOUTS.has(normalized) ? normalized : null;
}

function clampPositiveMs(value) {
  const durationMs = toNullableNumber(value);
  if (durationMs == null || durationMs <= 0) return null;
  return Math.max(1, Math.round(durationMs));
}

function durationMsFromShot(startSec, endSec) {
  const durationSec = Math.max(0, (Number(endSec) || 0) - (Number(startSec) || 0));
  return Math.max(0, Math.round(durationSec * 1000));
}

export function buildShotCentricAudioPlan({
  shots = [],
  activationReason = 'shot_centric',
  gapPolicy = {},
  maxShotDurationSec = 6,
}) {
  const normalizedGapPolicy = normalizeGapPolicy(gapPolicy || {});
  const errors = [];
  const blocks = [];
  const shotHintsById = {};
  const seenShotIds = new Set();
  const shotsInput = Array.isArray(shots) ? shots : [];

  for (let index = 0; index < shotsInput.length; index += 1) {
    const shot = shotsInput[index] || {};
    const shotIdRaw = String(shot?.id ?? '').trim();
    const shotId = shotIdRaw || `shot_${index + 1}`;
    if (seenShotIds.has(shotId)) {
      errors.push(`shots[${index}] duplicate id "${shotId}"`);
      continue;
    }
    seenShotIds.add(shotId);

    const startSec = toNullableNumber(shot?.start_sec ?? shot?.startSec);
    const endSec = toNullableNumber(shot?.end_sec ?? shot?.endSec);
    if (startSec == null || endSec == null || endSec <= startSec) {
      errors.push(`shots[${index}] invalid start_sec/end_sec`);
      continue;
    }
    const shotDurationSec = endSec - startSec;
    if (shotDurationSec > Number(maxShotDurationSec || 6) + 0.0001) {
      errors.push(`shots[${index}] duration exceeds ${Number(maxShotDurationSec || 6)}s cap`);
    }

    const audioRoleHint = normalizeShotAudioRole(shot?.audio_role_hint ?? shot?.audioRoleHint);
    if (!audioRoleHint) {
      errors.push(`shots[${index}] audio_role_hint must be speech|gap|mixed`);
      continue;
    }

    const voiceoverSpanText = String(shot?.voiceover_span_text ?? shot?.voiceoverSpanText ?? '').trim();
    const rawWordStart = toNullableNumber(shot?.word_start ?? shot?.wordStart);
    const rawWordEnd = toNullableNumber(shot?.word_end ?? shot?.wordEnd);
    // Some persisted gap shots use 0/0 as a sentinel for "no transcript span".
    const isGapZeroSpan = audioRoleHint === 'gap' && rawWordStart === 0 && rawWordEnd === 0;
    const hasWordStart = isGapZeroSpan ? false : (Number.isFinite(shot?.word_start) || Number.isFinite(shot?.wordStart));
    const hasWordEnd = isGapZeroSpan ? false : (Number.isFinite(shot?.word_end) || Number.isFinite(shot?.wordEnd));
    const wordStart = isGapZeroSpan ? null : rawWordStart;
    const wordEnd = isGapZeroSpan ? null : rawWordEnd;

    const mixedLayoutHint = normalizeMixedLayout(shot?.mixed_layout_hint ?? shot?.mixedLayoutHint);
    const mixedGapMsHint = clampPositiveMs(shot?.mixed_gap_ms_hint ?? shot?.mixedGapMsHint);
    const pauseBeforeMsHint = clampPositiveMs(shot?.pause_before_ms_hint ?? shot?.pauseBeforeMsHint);
    const pauseAfterMsHint = clampPositiveMs(shot?.pause_after_ms_hint ?? shot?.pauseAfterMsHint);
    const audioBlockIdsHint = [];

    if (audioRoleHint === 'gap') {
      if (voiceoverSpanText !== '') {
        errors.push(`shots[${index}] gap shot must have empty voiceover_span_text`);
      }
      if (hasWordStart || hasWordEnd) {
        errors.push(`shots[${index}] gap shot must omit word_start/word_end`);
      }
      const gapBlockId = `gb_${shotId}`;
      const gapDurationMs = durationMsFromShot(startSec, endSec);
      blocks.push({
        id: gapBlockId,
        kind: 'gap',
        afterBlockId: null,
        durationMs: gapDurationMs,
        source: 'policy_default',
        durationSource: 'shot_duration',
        anchorShotIds: [shotId],
      });
      audioBlockIdsHint.push(gapBlockId);
    }

    if (audioRoleHint === 'speech' || audioRoleHint === 'mixed') {
      if (!voiceoverSpanText) {
        errors.push(`shots[${index}] ${audioRoleHint} shot requires non-empty voiceover_span_text`);
      }
      if (wordStart == null || wordEnd == null || wordEnd < wordStart) {
        errors.push(`shots[${index}] ${audioRoleHint} shot requires valid word_start/word_end`);
      }

      if (audioRoleHint === 'mixed' && !mixedLayoutHint) {
        errors.push(`shots[${index}] mixed shot requires mixed_layout_hint`);
      }

      const speechBlockId = `sb_${shotId}`;
      const gapBlockId = `gb_${shotId}`;
      const speechBlock = {
        id: speechBlockId,
        kind: 'speech',
        role: 'narrator',
        text: voiceoverSpanText,
        wordStart,
        wordEnd,
        anchorShotIds: [shotId],
      };

      if (audioRoleHint === 'speech') {
        if (pauseBeforeMsHint != null) {
          const beforeGapId = `gb_${shotId}_pre`;
          blocks.push({
            id: beforeGapId,
            kind: 'gap',
            afterBlockId: null,
            durationMs: pauseBeforeMsHint,
            source: 'llm_hint',
            durationSource: 'pause_before_hint',
            anchorShotIds: [shotId],
          });
          audioBlockIdsHint.push(beforeGapId);
        }
        blocks.push(speechBlock);
        audioBlockIdsHint.push(speechBlockId);
        if (pauseAfterMsHint != null) {
          const afterGapId = `gb_${shotId}_post`;
          blocks.push({
            id: afterGapId,
            kind: 'gap',
            afterBlockId: speechBlockId,
            durationMs: pauseAfterMsHint,
            source: 'llm_hint',
            durationSource: 'pause_after_hint',
            anchorShotIds: [shotId],
          });
          audioBlockIdsHint.push(afterGapId);
        }
      } else if (mixedLayoutHint === 'gap_then_speech') {
        const gapDurationMs = mixedGapMsHint ?? Math.max(normalizedGapPolicy.minGapMs, Math.round(Math.min(normalizedGapPolicy.maxGapMs, durationMsFromShot(startSec, endSec) * 0.35)));
        blocks.push({
          id: gapBlockId,
          kind: 'gap',
          afterBlockId: null,
          durationMs: gapDurationMs,
          source: mixedGapMsHint != null ? 'llm_hint' : 'policy_default',
          durationSource: mixedGapMsHint != null ? 'mixed_gap_hint' : 'policy_default',
          anchorShotIds: [shotId],
        });
        blocks.push(speechBlock);
        audioBlockIdsHint.push(gapBlockId, speechBlockId);
      } else {
        blocks.push(speechBlock);
        const gapDurationMs = mixedGapMsHint ?? Math.max(normalizedGapPolicy.minGapMs, Math.round(Math.min(normalizedGapPolicy.maxGapMs, durationMsFromShot(startSec, endSec) * 0.35)));
        blocks.push({
          id: gapBlockId,
          kind: 'gap',
          afterBlockId: speechBlockId,
          durationMs: gapDurationMs,
          source: mixedGapMsHint != null ? 'llm_hint' : 'policy_default',
          durationSource: mixedGapMsHint != null ? 'mixed_gap_hint' : 'policy_default',
          anchorShotIds: [shotId],
        });
        audioBlockIdsHint.push(speechBlockId, gapBlockId);
      }
    }

    shotHintsById[shotId] = {
      shotId,
      audioRoleHint,
      voiceoverSpanText,
      wordStart: wordStart != null ? Number(wordStart) : null,
      wordEnd: wordEnd != null ? Number(wordEnd) : null,
      mixedLayoutHint: mixedLayoutHint || null,
      mixedGapMsHint: mixedGapMsHint != null ? Number(mixedGapMsHint) : null,
      pauseBeforeMsHint: pauseBeforeMsHint != null ? Number(pauseBeforeMsHint) : null,
      pauseAfterMsHint: pauseAfterMsHint != null ? Number(pauseAfterMsHint) : null,
      startSec: Number(startSec),
      endSec: Number(endSec),
      provisionalDurationSec: Number(shotDurationSec),
      audioBlockIdsHint,
    };
  }

  if (errors.length) {
    return { ok: false, errors };
  }

  let lastSpeechId = null;
  for (const block of blocks) {
    if (block?.kind === 'speech') {
      lastSpeechId = String(block?.id || '');
      continue;
    }
    if (!block?.afterBlockId && lastSpeechId) {
      block.afterBlockId = lastSpeechId;
    }
  }

  return {
    ok: true,
    errors: [],
    shotHintsById,
    audioPlan: {
      mode: 'blocks',
      provisional: true,
      activationReason: String(activationReason || 'shot_centric'),
      gapPolicy: normalizedGapPolicy,
      blocks,
    },
  };
}

export function getWordWindowFromTimings(words = [], wordStart, wordEnd) {
  const entries = Array.isArray(words) ? words : [];
  if (!entries.length) return null;
  const ws = Number(wordStart);
  const we = Number(wordEnd);
  if (!Number.isFinite(ws) || !Number.isFinite(we) || we < ws) return null;
  const startIndex = Math.max(1, Math.floor(ws)) - 1;
  const endIndex = Math.max(1, Math.floor(we)) - 1;
  const startWord = entries[Math.min(startIndex, entries.length - 1)] || null;
  const endWord = entries[Math.min(endIndex, entries.length - 1)] || null;
  const startSec = Number(startWord?.startSec ?? startWord?.start);
  const endSec = Number(endWord?.endSec ?? endWord?.end);
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec < startSec) return null;
  return { startSec, endSec, durationSec: Math.max(0, endSec - startSec) };
}

function estimateSpeechDurationSecFromBlock(block = {}) {
  const text = String(block?.text || '').trim();
  const textWords = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const ws = Number(block?.wordStart);
  const we = Number(block?.wordEnd);
  const alignedWords = Number.isFinite(ws) && Number.isFinite(we) && we >= ws
    ? Math.max(0, Math.floor(we - ws + 1))
    : 0;
  const words = Math.max(textWords, alignedWords);
  if (words <= 0) return 1.2;
  const punctuationPauses = (text.match(/[,.!?;:]/g) || []).length;
  const punctuationBonus = Math.min(0.9, punctuationPauses * 0.12);
  const estimate = (words * 0.34) + 0.2 + punctuationBonus;
  return clampNumber(estimate, 0.45, 12);
}

export function normalizeAudioPlan({
  audioPlan,
  activationReason = 'none',
  voiceoverText = '',
}) {
  const planMode = String(audioPlan?.mode || '').toLowerCase();
  const gapPolicy = normalizeGapPolicy(audioPlan?.gapPolicy || {});
  const blocksInput = Array.isArray(audioPlan?.blocks) ? audioPlan.blocks : [];
  const blocks = [];

  for (let i = 0; i < blocksInput.length; i += 1) {
    const block = blocksInput[i] || {};
    const kind = String(block?.kind || '').toLowerCase();
    const id = coerceId(block?.id, `b${i + 1}`);
    if (kind === 'speech') {
      const text = String(block?.text || '').trim();
      if (!text) continue;
      blocks.push({
        id,
        kind: 'speech',
        role: String(block?.role || 'voiceover').trim() || 'voiceover',
        text,
        wordStart: Number.isFinite(block?.wordStart) ? Number(block.wordStart) : null,
        wordEnd: Number.isFinite(block?.wordEnd) ? Number(block.wordEnd) : null,
        anchorShotIds: toStringArray(block?.anchorShotIds),
      });
      continue;
    }
    if (kind === 'gap') {
      const parsedExplicit = parsePauseMsFromText(String(block?.marker || block?.text || ''));
      const source = detectGapSource(block?.source) || (parsedExplicit != null ? 'explicit_marker' : 'llm_hint');
      const durationMsRaw = toNumber(block?.durationMs ?? block?.llmHintDurationMs ?? parsedExplicit, null);
      blocks.push({
        id,
        kind: 'gap',
        afterBlockId: block?.afterBlockId ? String(block.afterBlockId) : null,
        durationMs: durationMsRaw,
        source,
        anchorShotIds: toStringArray(block?.anchorShotIds),
      });
    }
  }

  if (!blocks.length) {
    const fallbackText = String(voiceoverText || '').trim();
    blocks.push({
      id: 'b1',
      kind: 'speech',
      role: 'voiceover',
      text: fallbackText,
      wordStart: null,
      wordEnd: null,
      anchorShotIds: [],
    });
  }

  let lastSpeechId = null;
  for (const block of blocks) {
    if (block.kind === 'speech') {
      lastSpeechId = block.id;
      continue;
    }
    if (!block.afterBlockId && lastSpeechId) {
      block.afterBlockId = lastSpeechId;
    }
  }

  const mode = planMode === 'blocks' ? 'blocks' : 'blocks';
  return {
    mode,
    activationReason: String(audioPlan?.activationReason || activationReason || 'none'),
    gapPolicy,
    blocks,
  };
}

export function resolveGapDurationMs(block, gapPolicy) {
  const policy = normalizeGapPolicy(gapPolicy || {});
  const source = detectGapSource(block?.source) || 'policy_default';
  const naturalBridgeDuration = source === 'natural_bridge'
    ? toNumber(block?.durationMs, null)
    : null;
  if (naturalBridgeDuration != null && naturalBridgeDuration > 0) {
    return Math.max(1, Math.round(naturalBridgeDuration));
  }
  const explicitDuration = source === 'explicit_marker'
    ? toNumber(block?.durationMs ?? parsePauseMsFromText(String(block?.marker || block?.text || '')), null)
    : null;
  const llmHintDuration = source === 'llm_hint' ? toNumber(block?.durationMs, null) : toNumber(block?.llmHintDurationMs, null);
  const policyDefault = Math.round((policy.minGapMs + Math.min(policy.maxGapMs, Math.max(policy.minGapMs, 900))) / 2);
  const selected = explicitDuration ?? llmHintDuration ?? policyDefault;
  return clampNumber(selected, policy.minGapMs, policy.maxGapMs);
}

export function resolveBlocksTimeline({
  blocks = [],
  gapPolicy = {},
  speechDurationsSec = {},
}) {
  const policy = normalizeGapPolicy(gapPolicy || {});
  let cursor = 0;
  const resolvedBlocks = [];
  for (const rawBlock of Array.isArray(blocks) ? blocks : []) {
    const block = { ...(rawBlock || {}) };
    if (block.kind === 'speech') {
      const providedDuration = Number(speechDurationsSec?.[String(block.id)] ?? block.durationSec ?? 0) || 0;
      const blockDuration = providedDuration > 0
        ? Math.max(0, providedDuration)
        : estimateSpeechDurationSecFromBlock(block);
      const startSec = cursor;
      const endSec = startSec + blockDuration;
      resolvedBlocks.push({
        ...block,
        startSec,
        endSec,
        durationSec: blockDuration,
      });
      cursor = endSec;
      continue;
    }
    const gapDurationMs = resolveGapDurationMs(block, policy);
    const gapDurationSec = gapDurationMs / 1000;
    const startSec = cursor;
    const endSec = startSec + gapDurationSec;
    resolvedBlocks.push({
      ...block,
      kind: 'gap',
      source: detectGapSource(block?.source) || 'policy_default',
      durationMs: gapDurationMs,
      durationSec: gapDurationSec,
      startSec,
      endSec,
    });
    cursor = endSec;
  }
  return {
    blocks: resolvedBlocks,
    totalDurationSec: cursor,
    gapPolicy: policy,
  };
}

function blockOverlap(shotStart, shotEnd, blockStart, blockEnd) {
  const start = Math.max(shotStart, blockStart);
  const end = Math.min(shotEnd, blockEnd);
  if (end <= start) return null;
  return { start, end };
}

function deriveRoleFromWindows(windows = []) {
  if (!Array.isArray(windows) || !windows.length) return 'gap';
  const hasSpeech = windows.some((w) => w.kind === 'speech');
  const hasGap = windows.some((w) => w.kind === 'gap');
  if (hasSpeech && hasGap) return 'mixed';
  if (hasSpeech) return 'speech';
  return 'gap';
}

export function deriveShotAudioWindows(shots = [], resolvedBlocks = []) {
  return (Array.isArray(shots) ? shots : []).map((shot) => {
    const startSec = Number(shot?.startSec ?? shot?.start_sec ?? 0) || 0;
    const endSec = Number(shot?.endSec ?? shot?.end_sec ?? startSec) || startSec;
    const windows = [];
    for (const block of Array.isArray(resolvedBlocks) ? resolvedBlocks : []) {
      const blockStart = Number(block?.startSec);
      const blockEnd = Number(block?.endSec);
      if (!Number.isFinite(blockStart) || !Number.isFinite(blockEnd) || blockEnd <= blockStart) continue;
      const overlap = blockOverlap(startSec, endSec, blockStart, blockEnd);
      if (!overlap) continue;
      windows.push({
        blockId: String(block.id),
        kind: block.kind === 'speech' ? 'speech' : 'gap',
        globalStartSec: overlap.start,
        globalEndSec: overlap.end,
        localStartSec: overlap.start - startSec,
        localEndSec: overlap.end - startSec,
      });
    }
    const audioBlockIds = Array.from(new Set(windows.map((item) => String(item.blockId))));
    return {
      shotId: String(shot?.id ?? ''),
      audioWindows: windows,
      audioRole: deriveRoleFromWindows(windows),
      audioBlockIds,
    };
  });
}

async function runBinary(bin, args) {
  await execFileAsync(bin, args, { timeout: 120000 });
}

async function binaryExists(bin) {
  try {
    await execFileAsync(bin, ['-version'], { timeout: 10000 });
    return true;
  } catch {
    return false;
  }
}

async function downloadToFile(url, filePath) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch media (${response.status})`);
  }
  const data = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(filePath, data);
}

async function removeDirSafe(dirPath) {
  try {
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {}
}

const SPEECH_SOURCE_COALESCE_DELTA_SEC = 0.02;

function toRenderUnits(blocks = []) {
  const units = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    const kind = String(block?.kind || '').trim().toLowerCase();
    if (kind === 'speech_audio') {
      const blockId = String(block?.id || '');
      const audioUrl = String(block?.audioUrl || '').trim();
      if (audioUrl) {
        units.push({
          kind: 'speech_audio',
          blockIds: blockId ? [blockId] : [],
          audioUrl,
        });
      }
      continue;
    }
    if (kind === 'speech_source_slice') {
      const blockId = String(block?.id || '');
      const sourceAudioUrl = String(block?.sourceAudioUrl || '').trim();
      const sourceStartSec = Number(block?.sourceStartSec);
      const sourceEndSec = Number(block?.sourceEndSec);
      if (
        sourceAudioUrl
        && Number.isFinite(sourceStartSec)
        && Number.isFinite(sourceEndSec)
        && sourceEndSec > sourceStartSec
      ) {
        units.push({
          kind: 'speech_source_slice',
          blockIds: blockId ? [blockId] : [],
          sourceAudioUrl,
          sourceStartSec,
          sourceEndSec,
        });
      }
      continue;
    }
    if (kind === 'speech') {
      const blockId = String(block?.id || '');
      const audioUrl = String(block?.audioUrl || '').trim();
      const sourceAudioUrl = String(block?.sourceAudioUrl || '').trim();
      const sourceStartSec = Number(block?.sourceStartSec);
      const sourceEndSec = Number(block?.sourceEndSec);
      if (audioUrl) {
        units.push({
          kind: 'speech_audio',
          blockIds: blockId ? [blockId] : [],
          audioUrl,
        });
        continue;
      }
      if (
        sourceAudioUrl
        && Number.isFinite(sourceStartSec)
        && Number.isFinite(sourceEndSec)
        && sourceEndSec > sourceStartSec
      ) {
        units.push({
          kind: 'speech_source_slice',
          blockIds: blockId ? [blockId] : [],
          sourceAudioUrl,
          sourceStartSec,
          sourceEndSec,
        });
      }
      continue;
    }
    const durationSec = Number(block?.durationSec ?? (Number(block?.durationMs) / 1000));
    if (!Number.isFinite(durationSec) || durationSec <= 0) continue;
    units.push({
      kind: 'gap',
      durationSec,
    });
  }
  return units;
}

function canCoalesceSourceSlicePair(left, right) {
  if (!left || !right) return false;
  if (left.kind !== 'speech_source_slice' || right.kind !== 'speech_source_slice') return false;
  if (String(left.sourceAudioUrl || '') !== String(right.sourceAudioUrl || '')) return false;
  const leftEnd = Number(left.sourceEndSec);
  const rightStart = Number(right.sourceStartSec);
  if (!Number.isFinite(leftEnd) || !Number.isFinite(rightStart)) return false;
  return Math.abs(rightStart - leftEnd) <= SPEECH_SOURCE_COALESCE_DELTA_SEC;
}

function coalesceRenderUnits(units = []) {
  const input = Array.isArray(units) ? units : [];
  const diagnostics = {
    coalesceCandidates: 0,
    coalescedGroups: 0,
    coalescedBlocks: 0,
    coalescedBlockGroups: [],
    unitsBefore: input.length,
    unitsAfter: 0,
  };
  const out = [];
  let i = 0;
  while (i < input.length) {
    const current = input[i];
    if (current?.kind !== 'speech_source_slice') {
      out.push(current);
      i += 1;
      continue;
    }

    const group = [current];
    let groupEndSec = Number(current.sourceEndSec);
    let j = i + 1;
    while (j < input.length) {
      const next = input[j];
      if (next?.kind !== 'speech_source_slice') break;
      if (String(next.sourceAudioUrl || '') !== String(current.sourceAudioUrl || '')) break;
      diagnostics.coalesceCandidates += 1;
      if (!canCoalesceSourceSlicePair(group[group.length - 1], next)) break;
      group.push(next);
      groupEndSec = Math.max(groupEndSec, Number(next.sourceEndSec));
      j += 1;
    }

    if (group.length > 1) {
      diagnostics.coalescedGroups += 1;
      diagnostics.coalescedBlocks += group.length;
      diagnostics.coalescedBlockGroups.push(group.flatMap((item) => (Array.isArray(item?.blockIds) ? item.blockIds : [])));
      out.push({
        kind: 'speech_source_slice',
        blockIds: group.flatMap((item) => (Array.isArray(item?.blockIds) ? item.blockIds : [])),
        sourceAudioUrl: current.sourceAudioUrl,
        sourceStartSec: Number(current.sourceStartSec),
        sourceEndSec: groupEndSec,
      });
      i = j;
      continue;
    }

    out.push(current);
    i += 1;
  }
  diagnostics.unitsAfter = out.length;
  return { units: out, diagnostics };
}

export async function probeAudioDurationSecFromUrl(audioUrl) {
  const ffprobeAvailable = await binaryExists('ffprobe');
  if (!ffprobeAvailable) return null;
  const workDir = await fs.mkdtemp(path.join(tmpdir(), 'probe-audio-'));
  try {
    const inputPath = path.join(workDir, 'input.mp3');
    await downloadToFile(audioUrl, inputPath);
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nk=1:nw=1', inputPath],
      { timeout: 30000 }
    );
    const duration = Number(String(stdout || '').trim());
    if (!Number.isFinite(duration) || duration < 0) return null;
    return duration;
  } catch {
    return null;
  } finally {
    await removeDirSafe(workDir);
  }
}

function isOrchestratorVoiceoverComposeEnabled() {
  const explicit = process.env.ORCHESTRATOR_AUDIO_COMPOSE_ENABLED;
  if (explicit == null || String(explicit).trim() === '') {
    return !!process.env.ORCHESTRATOR_API_URL;
  }
  return parseBoolean(explicit, false);
}

function getOrchestratorVoiceoverComposeUrl() {
  const override = String(process.env.ORCHESTRATOR_AUDIO_COMPOSE_URL || '').trim();
  if (override) return override;
  const base = String(process.env.ORCHESTRATOR_API_URL || '').trim();
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}/audio/voiceover/master:build`;
}

export async function renderMasterVoiceoverTrackViaOrchestrator({
  blocks = [],
  projectId = null,
  lang = null,
} = {}) {
  if (!isOrchestratorVoiceoverComposeEnabled()) {
    return { ok: false, reason: 'orchestrator_disabled', buffer: null, url: null, diagnostics: null };
  }
  const composeUrl = getOrchestratorVoiceoverComposeUrl();
  if (!composeUrl) {
    return { ok: false, reason: 'orchestrator_url_missing', buffer: null, url: null, diagnostics: null };
  }

  const timeoutMs = clampNumber(process.env.ORCHESTRATOR_AUDIO_COMPOSE_TIMEOUT_MS ?? 120000, 5000, 600000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('orchestrator_timeout')), timeoutMs);
  try {
    const response = await fetch(composeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.ORCHESTRATOR_API_KEY || 'dev-key'}`,
      },
      body: JSON.stringify({
        projectId: projectId || undefined,
        lang: lang || undefined,
        blocks: Array.isArray(blocks) ? blocks : [],
        output: { format: 'mp3', sampleRate: 44100, channels: 2 },
      }),
      signal: controller.signal,
    });

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      return {
        ok: false,
        reason: `orchestrator_http_${response.status}`,
        buffer: null,
        url: null,
        diagnostics: { status: response.status, bodyPreview: String(errorText || '').slice(0, 400) },
      };
    }

    if (contentType.includes('application/json')) {
      const payload = await response.json().catch(() => ({}));
      const audioUrl = String(payload?.audioUrl || payload?.url || '').trim() || null;
      const audioBase64 = String(payload?.audioBase64 || '').trim();
      if (audioBase64) {
        return {
          ok: true,
          reason: null,
          buffer: Buffer.from(audioBase64, 'base64'),
          url: audioUrl,
          diagnostics: payload?.diagnostics || null,
        };
      }
      if (audioUrl) {
        return {
          ok: true,
          reason: null,
          buffer: null,
          url: audioUrl,
          diagnostics: payload?.diagnostics || null,
        };
      }
      return {
        ok: false,
        reason: 'orchestrator_missing_audio_payload',
        buffer: null,
        url: null,
        diagnostics: payload?.diagnostics || null,
      };
    }

    const audioBuffer = Buffer.from(await response.arrayBuffer());
    if (!audioBuffer.length) {
      return { ok: false, reason: 'orchestrator_empty_audio', buffer: null, url: null, diagnostics: null };
    }
    return { ok: true, reason: null, buffer: audioBuffer, url: null, diagnostics: null };
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    return {
      ok: false,
      reason: aborted ? 'orchestrator_timeout' : (error?.message || 'orchestrator_request_failed'),
      buffer: null,
      url: null,
      diagnostics: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function renderMasterVoiceoverTrack(blocks = []) {
  const ffmpegAvailable = await binaryExists('ffmpeg');
  if (!ffmpegAvailable) {
    return {
      ok: false,
      reason: 'ffmpeg_unavailable',
      buffer: null,
      diagnostics: {
        coalesceCandidates: 0,
        coalescedGroups: 0,
        coalescedBlocks: 0,
        coalescedBlockGroups: [],
        unitsBefore: 0,
        unitsAfter: 0,
      },
    };
  }
  const workDir = await fs.mkdtemp(path.join(tmpdir(), 'vo-master-'));
  try {
    const renderUnits = toRenderUnits(blocks);
    const coalesced = coalesceRenderUnits(renderUnits);
    const units = coalesced.units;
    const coalesceDiagnostics = coalesced.diagnostics;
    const segmentFiles = [];
    const sourceFileCache = new Map();
    async function ensureSourceFile(url) {
      const key = String(url || '').trim();
      if (!key) return null;
      if (sourceFileCache.has(key)) return sourceFileCache.get(key);
      const srcPath = path.join(workDir, `source-${sourceFileCache.size}.src`);
      await downloadToFile(key, srcPath);
      sourceFileCache.set(key, srcPath);
      return srcPath;
    }
    let index = 0;
    for (const unit of units) {
      const outPath = path.join(workDir, `seg-${index}.wav`);
      if (unit?.kind === 'speech_audio') {
        const srcPath = await ensureSourceFile(unit.audioUrl);
        await runBinary('ffmpeg', ['-y', '-i', srcPath, '-vn', '-ac', '2', '-ar', '44100', outPath]);
        segmentFiles.push(outPath);
        index += 1;
        continue;
      }
      if (unit?.kind === 'speech_source_slice') {
        const srcPath = await ensureSourceFile(unit.sourceAudioUrl);
        await runBinary('ffmpeg', [
          '-y',
          '-ss', String(unit.sourceStartSec),
          '-to', String(unit.sourceEndSec),
          '-i', srcPath,
          '-vn',
          '-ac', '2',
          '-ar', '44100',
          outPath,
        ]);
        segmentFiles.push(outPath);
        index += 1;
        continue;
      }
      if (unit?.kind === 'gap') {
        await runBinary('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', String(unit.durationSec), outPath]);
        segmentFiles.push(outPath);
        index += 1;
      }
    }

    if (!segmentFiles.length) {
      return { ok: false, reason: 'no_segments', buffer: null, diagnostics: coalesceDiagnostics };
    }

    const concatFile = path.join(workDir, 'concat.txt');
    const concatBody = `${segmentFiles.map((segment) => `file '${segment.replace(/'/g, "'\\''")}'`).join('\n')}\n`;
    await fs.writeFile(concatFile, concatBody);

    const outputPath = path.join(workDir, 'master.mp3');
    await runBinary('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatFile, '-ar', '44100', '-ac', '2', '-c:a', 'mp3', outputPath]);
    const buffer = await fs.readFile(outputPath);
    return { ok: true, reason: null, buffer, diagnostics: coalesceDiagnostics };
  } catch (error) {
    return {
      ok: false,
      reason: error?.message || 'render_failed',
      buffer: null,
      diagnostics: {
        coalesceCandidates: 0,
        coalescedGroups: 0,
        coalescedBlocks: 0,
        coalescedBlockGroups: [],
        unitsBefore: 0,
        unitsAfter: 0,
      },
    };
  } finally {
    await removeDirSafe(workDir);
  }
}

export async function uploadAudioBufferToS3({ buffer, projectId, lang, keyPrefix = 'voiceover' }) {
  const bucket = process.env.S3_BUCKET || process.env.BUCKET_NAME || process.env.S3_BUCKET_NAME;
  if (!bucket || !buffer || !Buffer.isBuffer(buffer)) return null;
  const s3 = new AWS.S3({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1',
  });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 10);
  const key = `projects/${projectId}/variants/${lang}/${keyPrefix}/${stamp}-${hash}.mp3`;
  const result = await s3.upload({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: 'audio/mpeg',
    CacheControl: 'public, max-age=31536000',
  }).promise();
  const url = result?.Location || `https://${bucket}.s3.${process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1'}.amazonaws.com/${key}`;
  return { url, key, bucket };
}

export function stripUndefinedDeep(value) {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)).filter((item) => item !== undefined);
  }
  if (value && typeof value === 'object' && Object.prototype.toString.call(value) === '[object Object]') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, val]) => [key, stripUndefinedDeep(val)])
        .filter(([, val]) => val !== undefined)
    );
  }
  return value;
}
