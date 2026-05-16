/**
 * normalizeWords(transcript)
 *
 * PURPOSE
 * -------
 * Make the transcription output look the same no matter which shape
 * the API returned, so downstream code can always consume:
 *   [{ text: "word", start: 1.23, end: 1.48 }, ...]
 *
 * WHY NEEDED
 * ----------
 * With `response_format: "verbose_json"` + `timestamp_granularities: ["word","segment"]`,
 * OpenAI/Whisper may return:
 *   1) transcript.words                         // preferred, flat array of words
 *   2) transcript.segments[].words              // nested per-segment words
 *   3) transcript.segments[] without .words     // only segment-level text/times (coarser)
 *
 * This function:
 *   - Prefers the flat `transcript.words` when present
 *   - Falls back to flattening `segments[].words`
 *   - As a last resort, treats each whole segment as a single “word” (coarse cue seed)
 */
function normalizeWords(transcript) {
    if (Array.isArray(transcript?.words) && transcript.words.length) {
      return transcript.words
        .map(w => ({
          text: String(w.word ?? w.text ?? "").trim(),
          start: Number(w.start) || 0,
          end: Number(w.end) || 0,
        }))
        .filter(w => w.text);
    }
  
    const segs = Array.isArray(transcript?.segments) ? transcript.segments : [];
    const flat = [];
  
    for (const s of segs) {
      // If segment already has per-word timing, flatten it:
      if (Array.isArray(s?.words) && s.words.length) {
        for (const w of s.words) {
          flat.push({
            text: String(w.word ?? w.text ?? "").trim(),
            start: Number(w.start) || 0,
            end: Number(w.end) || 0,
          });
        }
      }
      // Otherwise, fall back to using the whole segment as one item (coarse):
      else if (typeof s?.text === "string" && s.text.trim()) {
        flat.push({
          text: s.text.trim(),
          start: Number(s.start) || 0,
          end: Number(s.end) || 0,
        });
      }
    }
  
    return flat.filter(w => w.text);
  }
  
  /**
   * makeCues(words)
   *
   * PURPOSE
   * -------
   * Convert per-word timings into human-friendly subtitle “cues” suitable
   * for SRT/VTT. Each cue contains:
   *   { start: <seconds>, end: <seconds>, text: "one or two lines" }
   *
   * HOW IT WORKS
   * ------------
   * - We accumulate words into a buffer until one of these limits is hit:
   *     * Text gets longer than ~two lines (MAX_LINE * 2 characters)
   *     * Duration of the buffer exceeds MAX_DUR seconds
   * - When a limit is hit, we:
   *     * Create a cue from the buffered words (start=first.start, end=last.end)
   *     * Ensure a minimum readable duration (MIN_DUR) to avoid “blinking” cues
   *     * Split the text into at most two lines via splitTwoLines() at a space
   * - Then we start a new buffer with the current word and continue.
   *
   * TUNING CONSTANTS
   * ----------------
   *  MAX_LINE ~42 chars   → keeps each line short enough to read
   *  MAX_DUR  ~7 seconds  → avoids overly long, dense cues
   *  MIN_DUR  ~1.5 sec    → prevents cues from flashing too quickly
   *
   * RATIONALE
   * ---------
   * These heuristics align with common subtitling guidelines: ≤2 lines,
   * ~17 chars/sec reading speed, and ~1.5–7s per cue.
   */
  function makeCues(words) {
    const cues = [];
    if (!words.length) return cues;
  
    const MAX_LINE = 42;
    const MAX_DUR = 7;
    const MIN_DUR = 1.5;
  
    let line = [];
  
    for (const w of words) {
      const start = line[0]?.start ?? w.start;
      const trialText = [...line, w].map(x => x.text).join(" ");
      const tooLong = trialText.length > MAX_LINE * 2;   // > two short lines
      const tooSlow = (w.end - start) > MAX_DUR;         // > max cue duration
  
      // If adding this word would exceed our limits, flush the current buffer as a cue:
      if (line.length && (tooLong || tooSlow)) {
        const s = line[0].start;
        let e = line[line.length - 1].end;
  
        // Ensure minimum on-screen time so the cue is readable:
        if ((e - s) < MIN_DUR) e = Math.min(s + MIN_DUR, w.end);
  
        cues.push({
          start: s,
          end: e,
          text: splitTwoLines(line.map(x => x.text).join(" "), MAX_LINE),
        });
  
        // Start a new buffer with the current word:
        line = [w];
      } else {
        // Still within limits; keep accumulating:
        line.push(w);
      }
    }
  
    // Flush any remaining words as the final cue:
    if (line.length) {
      cues.push({
        start: line[0].start,
        end: line[line.length - 1].end,
        text: splitTwoLines(line.map(x => x.text).join(" "), MAX_LINE),
      });
    }
  
    return cues;
  }

  // --- makeCues_v2.js (same place you build captions_default) ---
function makeCuesV2(words, { mode = "short" } = {}) {
  const presets = {
    short:  { MAX_LINE: 28, MAX_DUR: 4.0, MIN_DUR: 1.2 },
    medium: { MAX_LINE: 36, MAX_DUR: 5.5, MIN_DUR: 1.4 },
    long:   { MAX_LINE: 44, MAX_DUR: 7.0, MIN_DUR: 1.6 },
  };
  const P = presets[mode] || presets.short;

  const cues = [];
  if (!words?.length) return cues;

  let buf = [];
  for (const w of words) {
    const start = buf[0]?.start ?? w.start;
    const candidate = [...buf, w].map(x => x.text).join(" ");
    const tooLong = candidate.length > P.MAX_LINE * 2;  // two short lines
    const tooSlow = (w.end - start) > P.MAX_DUR;        // too long on screen

    if (buf.length && (tooLong || tooSlow)) {
      const s = buf[0].start;
      let e  = buf[buf.length - 1].end;
      // enforce readability
      if ((e - s) < P.MIN_DUR) e = Math.min(s + P.MIN_DUR, w.end);

      cues.push({
        start: s,
        end: e,
        text: splitTwoLines(buf.map(x => x.text).join(" "), P.MAX_LINE),
      });
      buf = [w];
    } else {
      buf.push(w);
    }
  }

  if (buf.length) {
    cues.push({
      start: buf[0].start,
      end:   buf[buf.length - 1].end,
      text:  splitTwoLines(buf.map(x => x.text).join(" "), presets[mode].MAX_LINE),
    });
  }
  return cues;
}

// Break into <= 2 lines without mid-word breaks; bias to natural splits.
function splitTwoLines(s, max) {
  const words = s.trim().split(/\s+/);
  if (words.join(" ").length <= max) return words.join(" ");
  let line1 = [], line2 = [];
  for (const t of words) {
    const test = [...line1, t].join(" ");
    if (test.length <= max) line1.push(t);
    else line2.push(t);
  }
  // If line2 still too long, it’s fine; ASS will wrap within margins, but we aim for two lines.
  return line2.length ? `${line1.join(" ")}\n${line2.join(" ")}` : line1.join(" ");
}

  
  /**
   * splitTwoLines(text, max)
   *
   * PURPOSE
   * -------
   * Try to wrap a cue into at most two lines without breaking words.
   * We look near the middle of the string and split at the nearest space,
   * ensuring each line is roughly ≤ `max` characters.
   *
   * If no safe split point exists (e.g., a single long token), we return
   * the text as-is (single line).
   */
  // function splitTwoLines(t, max = 42) {
  //   const s = String(t || "").trim().replace(/\s+/g, " ");
  //   if (s.length <= max) return s;     // already short enough for one line
  
  //   const mid = Math.floor(s.length / 2);
  //   const cut = s.lastIndexOf(" ", mid);
  //   if (cut <= 0) return s;            // no space to split on
  
  //   return s.slice(0, cut) + "\n" + s.slice(cut + 1);
  // }
  
  export { normalizeWords, makeCues, makeCuesV2, splitTwoLines };
  