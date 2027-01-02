import type { LyricWord, SyncedLyrics } from "../../types";

export interface TimedWordSlot {
  text: string;
  wordIndexGlobal: number;
  lineIndex: number;
  startMs: number;
  endMs: number;
}

export interface FisheyeTimingState {
  hasLyrics: boolean;
  isInstrumental: boolean;
  /** Oldest visible word (top Tier 1). */
  tier1: TimedWordSlot | null;
  /** Previous word (middle Tier 2). */
  tier2: TimedWordSlot | null;
  /** Active focal word (bottom Tier 3). */
  active: TimedWordSlot | null;
  /** Exiting word above Tier 1 during transition. */
  exiting: TimedWordSlot | null;
  /** 0..1 eased progress of the current word entering the active focal slot. */
  transitionProgress: number;
  /** 0..1 bell curve peaking mid-transition for motion-echo trail. */
  transitionBlur: number;
  /** 0..1 overall progress through the active word's duration. */
  wordProgress: number;
  /** Monotonically changing key that detects word changes cleanly. */
  activeKey: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

/**
 * Flattens synced lyrics into a continuous timeline of words so Tier 1 / Tier 2 / Tier 3
 * flow seamlessly across line boundaries (just like VoxelVerse's "stars / Rain / over"
 * and "the / city / Butterflies" transitions).
 */
export class WordTimeline {
  private lastRef: SyncedLyrics | null = null;
  private words: TimedWordSlot[] = [];

  private ensureBuilt(lyrics: SyncedLyrics): void {
    if (lyrics === this.lastRef) return;
    this.lastRef = lyrics;
    this.words = [];

    let g = 0;
    for (let li = 0; li < lyrics.lines.length; li++) {
      const line = lyrics.lines[li];
      if (line.words && line.words.length > 0) {
        for (const w of line.words) {
          const clean = w.text.trim();
          if (!clean) continue;
          this.words.push({
            text: clean,
            wordIndexGlobal: g++,
            lineIndex: li,
            startMs: w.startMs,
            endMs: w.endMs,
          });
        }
      } else {
        const tokens = line.text.trim().split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        const step = Math.max(120, (line.endMs - line.startMs) / tokens.length);
        for (let i = 0; i < tokens.length; i++) {
          this.words.push({
            text: tokens[i],
            wordIndexGlobal: g++,
            lineIndex: li,
            startMs: line.startMs + i * step,
            endMs: line.startMs + (i + 1) * step,
          });
        }
      }
    }
  }

  sample(lyrics: SyncedLyrics, positionMs: number, transitionSpeed: number): FisheyeTimingState {
    this.ensureBuilt(lyrics);

    if (!this.words.length) {
      return {
        hasLyrics: false,
        isInstrumental: lyrics.instrumental,
        tier1: null,
        tier2: null,
        active: null,
        exiting: null,
        transitionProgress: 1,
        transitionBlur: 0,
        wordProgress: 0,
        activeKey: "empty",
      };
    }

    // Match BetterLyrics' 140ms anticipation lead-in so the entrance transition
    // lands right on the vocal beat instead of starting late.
    const LEAD_IN_MS = 140;
    const lookupMs = positionMs + LEAD_IN_MS;

    // Binary search last word with startMs <= lookupMs
    let lo = 0;
    let hi = this.words.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.words[mid].startMs <= lookupMs) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (idx < 0) {
      return {
        hasLyrics: false,
        isInstrumental: false,
        tier1: null,
        tier2: null,
        active: null,
        exiting: null,
        transitionProgress: 1,
        transitionBlur: 0,
        wordProgress: 0,
        activeKey: "lead-in",
      };
    }

    const active = this.words[idx];
    const tier2 = idx >= 1 ? this.words[idx - 1] : null;
    const tier1 = idx >= 2 ? this.words[idx - 2] : null;
    const exiting = idx >= 3 ? this.words[idx - 3] : null;

    const wordDur = Math.max(180, active.endMs - active.startMs);
    const wordElapsed = Math.max(0, positionMs - active.startMs);
    const wordProgress = clamp(wordElapsed / wordDur, 0, 1);

    // Trigger transition smoothly at startMs - 140ms (matching BetterLyricsView)
    const transElapsed = Math.max(0, lookupMs - active.startMs);
    const speed = clamp(transitionSpeed, 0.5, 2.0);
    const transMs = clamp((wordDur * 0.48) / speed, 185 / speed, 300 / speed);
    const rawT = clamp(transElapsed / Math.max(70, transMs), 0, 1);
    const transitionProgress = easeOutCubic(rawT);

    // Zero blur — words stay 100% sharp throughout the entire motion
    const transitionBlur = 0;

    return {
      hasLyrics: true,
      isInstrumental: false,
      tier1,
      tier2,
      active,
      exiting,
      transitionProgress,
      transitionBlur,
      wordProgress,
      activeKey: `${idx}:${active.text}`,
    };
  }
}

export type { LyricWord };
