import type { AnimationStyle, AppConfig, SyncedLyrics } from "../../types";
import type { FisheyeParams } from "../glPipeline";
import { computeFisheyeLayout } from "./layout";
import { WordTimeline } from "./timing";
import { TypographyRenderer } from "./typographyRenderer";

/**
 * Orchestrates timing resolution, 3-tier optical layout, typography rasterization,
 * and dirty-checked GPU upload flags so settled lyrics skip redraws & PCIe transfers!
 */
export class FisheyeEngine {
  private timeline = new WordTimeline();
  public readonly typography: TypographyRenderer;

  private curFocal: [number, number] = [0.5, 0.545];
  private curDistortion = 0.72;
  private initializedFocal = false;

  // Dirty-check cache so settled words don't trigger 60fps canvas redraws / texSubImage2D
  private lastDrawKey = "";
  private lastRedrawMs = 0;

  constructor(maxTextureSize = 4096) {
    this.typography = new TypographyRenderer(maxTextureSize);
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.typography.resize(cssWidth, cssHeight);
    this.lastDrawKey = "";
  }

  update(
    lyrics: SyncedLyrics,
    positionMs: number,
    cfg: AppConfig,
    fallbackTitle: string,
    fallbackArtist: string,
    timeSec: number,
    dtSec: number
  ): { params: FisheyeParams; needsUpload: boolean; isTransitioning: boolean } {
    const timing = this.timeline.sample(lyrics, positionMs, cfg.transitionSpeed);
    const { width, height } = this.typography.size;

    const isTransitioning = !timing.hasLyrics
      ? false
      : timing.transitionProgress < 0.995;

    const drawKey = `${width}x${height}|${timing.activeKey}|${cfg.fontFamily}|${cfg.fontWeight}|${cfg.italicMode}|${cfg.animationStyle}|${cfg.layout}|${cfg.showAlbumCard}|${cfg.showDoodleIcons}|${cfg.colorHighlight}|${cfg.colorLyrics}|${cfg.colorSurrounding}|${cfg.textScale}|${cfg.textWidth}|${cfg.supportingScale}|${fallbackTitle}`;

    // Full smooth redraws during transitions (zero blur, silky 60 FPS motion!)
    // + smooth drift on ship/flex/glide styles; static held words skip redundant uploads.
    // Only styles with motion that continues after the word settles need periodic
    // canvas redraws + texture uploads. Settled styles keep the last raster for free.
    const alwaysMoving: AnimationStyle[] = [
      "ship",
      "flex",
      "glide",
      "warp",
      "constellation",
      "echo",
      "prism",
      "reel",
      "follow_focus",
      "auto_mix",
    ];
    const swayActive = alwaysMoving.includes(cfg.animationStyle);
    const nowMs = timeSec * 1000;
    const keyChanged = drawKey !== this.lastDrawKey;
    const needsRedraw =
      keyChanged ||
      isTransitioning ||
      (swayActive && nowMs - this.lastRedrawMs > 30) ||
      (!timing.hasLyrics && nowMs - this.lastRedrawMs > 120);

    let needsUpload = false;
    if (needsRedraw) {
      const layout = computeFisheyeLayout(
        this.typography.ctx,
        timing,
        width,
        height,
        cfg,
        fallbackTitle,
        fallbackArtist,
        timeSec
      );
      this.typography.draw(layout, cfg, dtSec);
      this.lastDrawKey = drawKey;
      this.lastRedrawMs = nowMs;
      needsUpload = true;

      const targetDist = cfg.distortionStrength * layout.distortionFactor;
      if (!this.initializedFocal) {
        this.curFocal = [layout.focalUvGl[0], layout.focalUvGl[1]];
        this.curDistortion = targetDist;
        this.initializedFocal = true;
      } else {
        const k = 1 - Math.exp(-Math.min(0.1, dtSec) * 9.0);
        this.curFocal[0] += (layout.focalUvGl[0] - this.curFocal[0]) * k;
        this.curFocal[1] += (layout.focalUvGl[1] - this.curFocal[1]) * k;
        this.curDistortion += (targetDist - this.curDistortion) * k;
      }
    }

    return {
      params: {
        focalPoint: [this.curFocal[0], this.curFocal[1]],
        strength: this.curDistortion,
        radius: cfg.distortionRadius,
        transitionBlur: timing.hasLyrics ? timing.transitionBlur : 0,
        motionDir: 1.0,
        blurIntensity: cfg.blurIntensity,
      },
      needsUpload,
      isTransitioning,
    };
  }
}
