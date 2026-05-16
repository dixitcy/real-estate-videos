import 'server-only';

import OpenAI from 'openai';
import { FieldValue } from 'firebase-admin/firestore';
import { normalizeWords, makeCuesV2 } from '@/lib/captions';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function normalizeToken(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^a-z0-9' ]/g, ' ')
    .trim();
}

function tokenize(input) {
  return normalizeToken(input)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function alignSpanToWords({ span, words, fromWordIndex = 0 }) {
  const tokens = tokenize(span?.text || span?.spokenText || '');
  if (!tokens.length || !Array.isArray(words) || !words.length) return null;

  let best = null;
  for (let startIndex = Math.max(0, fromWordIndex); startIndex < words.length; startIndex += 1) {
    let cursor = startIndex;
    let firstMatch = null;
    let lastMatch = null;
    let matched = 0;
    let misses = 0;

    for (let tokenIndex = 0; tokenIndex < tokens.length && cursor < words.length; tokenIndex += 1) {
      const expected = tokens[tokenIndex];
      const word = words[cursor];
      const actual = tokenize(word?.text || '')[0] || '';
      if (actual === expected) {
        if (firstMatch == null) firstMatch = cursor;
        lastMatch = cursor;
        matched += 1;
        cursor += 1;
        continue;
      }
      misses += 1;
      cursor += 1;
      if (misses > Math.max(2, Math.floor(tokens.length * 0.25))) break;
    }

    const confidence = tokens.length ? matched / tokens.length : 0;
    if (firstMatch != null && lastMatch != null && confidence >= 0.55) {
      best = {
        confidence,
        firstMatch,
        lastMatch,
      };
      if (confidence >= 0.9) break;
    }
  }

  if (!best) return null;
  return {
    wordStart: best.firstMatch + 1,
    wordEnd: best.lastMatch + 1,
    startSec: Number(words[best.firstMatch]?.start || 0),
    endSec: Number(words[best.lastMatch]?.end || words[best.firstMatch]?.end || words[best.firstMatch]?.start || 0),
    confidence: Number(best.confidence.toFixed(3)),
  };
}

function buildFallbackSpan({ span, cursorSec = 0, totalDurationSec = 0 }) {
  const roughDuration = Math.max(1.2, Math.min(5.5, tokenize(span?.text || span?.spokenText || '').length * 0.34));
  const startSec = Math.max(0, Number(cursorSec || 0));
  const endSec = totalDurationSec
    ? Math.min(Number(totalDurationSec), Number((startSec + roughDuration).toFixed(3)))
    : Number((startSec + roughDuration).toFixed(3));
  return {
    wordStart: null,
    wordEnd: null,
    startSec,
    endSec: endSec > startSec ? endSec : Number((startSec + 1.2).toFixed(3)),
    confidence: 0,
  };
}

export async function transcribeAndPersistRealEstateVoiceover({
  firestore,
  projectId,
  lang,
  audioUrl,
  alignmentSpans = [],
} = {}) {
  if (!firestore) throw new Error('firestore is required');
  if (!projectId || !lang || !audioUrl) {
    throw new Error('projectId, lang, and audioUrl are required');
  }
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not configured');
  }

  const response = await fetch(audioUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch voiceover audio (${response.status})`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());

  const { promises: fs } = await import('fs');
  const { tmpdir } = await import('os');
  const path = await import('path');
  const tempPath = path.join(tmpdir(), `re-voiceover-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`);
  await fs.writeFile(tempPath, buffer);

  let transcript = null;
  try {
    const { createReadStream } = await import('fs');
    transcript = await openai.audio.transcriptions.create({
      model: 'whisper-1',
      file: createReadStream(tempPath),
      response_format: 'verbose_json',
      timestamp_granularities: ['word', 'segment'],
    });
  } finally {
    fs.unlink(tempPath).catch(() => {});
  }

  const wordsNorm = normalizeWords(transcript);
  const cues = makeCuesV2(wordsNorm, { mode: 'short' });
  const rawSegments = Array.isArray(transcript?.segments) ? transcript.segments : [];
  const totalDurationSec = wordsNorm.length
    ? Number(wordsNorm[wordsNorm.length - 1]?.end || 0)
    : Number(rawSegments[rawSegments.length - 1]?.end || 0);

  const alignedSpans = [];
  let nextWordIndex = 0;
  let nextCursorSec = 0;
  for (const span of Array.isArray(alignmentSpans) ? alignmentSpans : []) {
    const matched = alignSpanToWords({
      span,
      words: wordsNorm,
      fromWordIndex: nextWordIndex,
    }) || buildFallbackSpan({
      span,
      cursorSec: nextCursorSec,
      totalDurationSec,
    });
    const normalized = {
      id: String(span?.id || '').trim() || null,
      imageId: String(span?.imageId || '').trim() || null,
      imageName: String(span?.imageName || '').trim() || null,
      roomLabel: String(span?.roomLabel || '').trim() || null,
      text: String(span?.spokenText || span?.text || '').trim(),
      ...matched,
    };
    alignedSpans.push(normalized);
    nextCursorSec = Math.max(Number(normalized.endSec || 0), nextCursorSec);
    if (Number.isFinite(normalized.wordEnd)) {
      nextWordIndex = Math.max(nextWordIndex, Number(normalized.wordEnd || 0));
    }
  }

  const capsCol = firestore
    .collection('projects')
    .doc(projectId)
    .collection('variants')
    .doc(lang)
    .collection('captions');

  const now = FieldValue.serverTimestamp();
  const batch = firestore.batch();
  batch.set(capsCol.doc('default'), {
    language: lang,
    cues: cues.map((cue) => ({ startSec: cue.start, endSec: cue.end, text: cue.text })),
    createdAt: now,
    updatedAt: now,
  }, { merge: true });
  batch.set(capsCol.doc('words'), {
    language: lang,
    words: wordsNorm.map((word) => ({ text: word.text, startSec: word.start, endSec: word.end })),
    createdAt: now,
    updatedAt: now,
  }, { merge: true });
  batch.set(capsCol.doc('segments'), {
    language: lang,
    segments: rawSegments.map((segment) => ({
      startSec: Number(segment?.start || 0),
      endSec: Number(segment?.end || 0),
      text: String(segment?.text || '').trim(),
    })),
    createdAt: now,
    updatedAt: now,
  }, { merge: true });
  batch.set(capsCol.doc('intentCues'), {
    language: lang,
    cues: alignedSpans.map((span, index) => ({
      id: span.id || `re_cue_${index + 1}`,
      text: span.text,
      intent: 'benefit',
      role: 'room_narration',
      talkingBlockCandidate: true,
      startSec: span.startSec,
      endSec: span.endSec,
      durationSec: Math.max(0, Number(span.endSec || 0) - Number(span.startSec || 0)),
      wordStart: span.wordStart,
      wordEnd: span.wordEnd,
      imageId: span.imageId,
      imageName: span.imageName,
      roomLabel: span.roomLabel,
      confidence: span.confidence,
    })),
    createdAt: now,
    updatedAt: now,
  }, { merge: true });
  await batch.commit();

  return {
    text: String(transcript?.text || '').trim(),
    totalDurationSec,
    cues,
    words: wordsNorm.map((word) => ({ text: word.text, startSec: word.start, endSec: word.end })),
    segments: rawSegments.map((segment) => ({
      startSec: Number(segment?.start || 0),
      endSec: Number(segment?.end || 0),
      text: String(segment?.text || '').trim(),
    })),
    alignedSpans,
  };
}

