import type { AppConfig, SyncedLyrics } from "../types";

/**
 * Razor-sharp Apple Music / BetterLyrics-style smooth vertical scrolling lyrics renderer.
 * Uses GPU-composited transforms, progressive blur/opacity falloff, and word-level
 * karaoke highlight sweep driven by BetterLyrics TTML timestamps.
 */
export class BetterLyricsView {
  private lineEls: HTMLDivElement[] = [];
  private wordEls: HTMLSpanElement[][] = [];
  private lastLyricsRef: SyncedLyrics | null = null;
  private lastActiveIdx = -2;
  private lastFontKey = "";

  constructor(
    private container: HTMLDivElement,
    private scrollEl: HTMLDivElement
  ) {}

  setActive(active: boolean): void {
    this.container.classList.toggle("active", active);
    if (active) {
      this.lastActiveIdx = -2;
    }
  }

  invalidateScroll(): void {
    this.lastActiveIdx = -2;
  }

  /** Force typography restyle after a web font finishes loading. */
  refreshFonts(): void {
    this.lastFontKey = "";
    this.lastActiveIdx = -2;
  }

  private rebuild(lyrics: SyncedLyrics, cfg: AppConfig, fallbackTitle: string): void {
    this.scrollEl.innerHTML = "";
    this.lineEls = [];
    this.wordEls = [];
    this.lastActiveIdx = -2;

    if (!lyrics.lines.length) {
      const empty = document.createElement("div");
      empty.className = "bl-empty";
      empty.textContent = lyrics.instrumental
        ? "Instrumental"
        : fallbackTitle
        ? "Searching synced lyrics..."
        : "Play music to begin";
      this.scrollEl.appendChild(empty);
      return;
    }

    for (const line of lyrics.lines) {
      const lineDiv = document.createElement("div");
      lineDiv.className = "bl-line is-far";

      const words = line.words.length
        ? line.words
        : line.text.split(/\s+/).map((text) => ({ text, startMs: line.startMs, endMs: line.endMs }));

      const spans: HTMLSpanElement[] = [];
      for (const w of words) {
        const sp = document.createElement("span");
        sp.className = "bl-word";
        sp.textContent = w.text;
        lineDiv.appendChild(sp);
        spans.push(sp);
      }

      this.scrollEl.appendChild(lineDiv);
      this.lineEls.push(lineDiv);
      this.wordEls.push(spans);
    }

    this.applyTypography(cfg);
  }

  private applyTypography(cfg: AppConfig): void {
    const fontKey = `${cfg.fontFamily}|${cfg.textScale}|${cfg.colorHighlight}|${cfg.colorSurrounding}`;
    if (fontKey === this.lastFontKey) return;
    this.lastFontKey = fontKey;

    this.scrollEl.style.fontFamily = `"${cfg.fontFamily}", "Plus Jakarta Sans", "Inter", "Segoe UI Variable Display", system-ui, sans-serif`;
    this.scrollEl.style.setProperty("--bl-bright", cfg.colorHighlight);
    this.scrollEl.style.setProperty("--bl-dim", hexWithAlpha(cfg.colorSurrounding, 0.5));
    const scale = Math.max(0.65, Math.min(1.35, cfg.textScale));
    for (const el of this.lineEls) {
      el.style.fontSize = `calc(clamp(26px, 2.7vw, 44px) * ${scale.toFixed(2)})`;
    }
  }

  update(lyrics: SyncedLyrics, positionMs: number, cfg: AppConfig, fallbackTitle: string): void {
    if (lyrics !== this.lastLyricsRef) {
      this.lastLyricsRef = lyrics;
      this.rebuild(lyrics, cfg, fallbackTitle);
    } else {
      this.applyTypography(cfg);
    }

    if (!lyrics.lines.length || !this.lineEls.length) {
      this.scrollEl.style.transform = "translate3d(0, 0, 0)";
      return;
    }

    // Find current active line index
    let activeIdx = 0;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (positionMs >= lyrics.lines[i].startMs - 140) {
        activeIdx = i;
      } else {
        break;
      }
    }

    // Update line classes & smooth scroll offset when active line changes
    if (activeIdx !== this.lastActiveIdx) {
      this.lastActiveIdx = activeIdx;
      for (let i = 0; i < this.lineEls.length; i++) {
        const el = this.lineEls[i];
        const dist = i - activeIdx;
        el.classList.remove("is-active", "is-near", "is-mid", "is-far", "is-past");
        if (dist === 0) el.classList.add("is-active");
        else if (dist === -1) el.classList.add("is-past");
        else if (dist < -1) el.classList.add("is-far");
        else if (dist === 1 || dist === 2) el.classList.add("is-near");
        else if (dist === 3 || dist === 4) el.classList.add("is-mid");
        else el.classList.add("is-far");
      }

      const targetEl = this.lineEls[activeIdx];
      if (targetEl) {
        const containerH = this.container.clientHeight || window.innerHeight * 0.82;
        const focusY = containerH * 0.36;
        const offset = focusY - (targetEl.offsetTop + targetEl.offsetHeight * 0.5);
        this.scrollEl.style.transform = `translate3d(0, ${Math.round(offset)}px, 0)`;
      }
    }

    // Smooth word-by-word highlight fill inside active line (and mark previous lines sung)
    const activeLine = lyrics.lines[activeIdx];
    const activeSpans = this.wordEls[activeIdx];
    if (activeLine && activeSpans) {
      const words = activeLine.words;
      for (let wi = 0; wi < activeSpans.length; wi++) {
        const sp = activeSpans[wi];
        const w = words[wi];
        if (!w) continue;
        const isSung = positionMs >= w.endMs;
        const isSinging = positionMs >= w.startMs && positionMs < w.endMs;
        sp.classList.toggle("sung", isSung);
        sp.classList.toggle("singing", isSinging);
      }
    }

    // Ensure lines right before/after don't stay stuck with old word states
    if (activeIdx > 0) {
      for (const sp of this.wordEls[activeIdx - 1]) {
        sp.classList.add("sung");
        sp.classList.remove("singing");
      }
    }
    if (activeIdx + 1 < this.wordEls.length) {
      for (const sp of this.wordEls[activeIdx + 1]) {
        sp.classList.remove("sung", "singing");
      }
    }
  }
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(255,255,255,${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
