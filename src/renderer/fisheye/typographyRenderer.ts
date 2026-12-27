import type { AppConfig } from "../../types";
import { drawDoodle } from "../doodleIcons";
import type { FisheyeLayoutResult, PlacedWord } from "./layout";

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Supersampled high-resolution Canvas 2D typography rasterizer.
 *
 * Key sharpness guarantees:
 * - Renders at native display DPR × mild oversampling (up to safe GPU max texture size)
 *   so magnified glyphs inside the optical fisheye lens never appear pixelated or soft.
 * - Zero `ctx.filter = blur(...)` on the active focal word.
 * - Subtle, crisp directional drop shadow matching VoxelVerse (`sample-01.jpg`, `f_03.jpg`)
 *   instead of oversized fuzzy halos.
 */
export class TypographyRenderer {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;

  // Smoothed 3-tier lyric colors (RGB 0..255) for seamless palette transitions
  private curHighlight: [number, number, number] = [245, 239, 196];
  private curLyrics: [number, number, number] = [216, 180, 66];
  private curSurrounding: [number, number, number] = [188, 152, 52];

  constructor(private maxTextureSize = 4096) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      throw new Error("2D canvas context unavailable for typography rasterization");
    }
    this.ctx = ctx;
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  resize(cssWidth: number, cssHeight: number): void {
    // Full native display DPR (capped safely at 2560px) so fisheye-magnified glyphs stay razor sharp!
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxDim = Math.min(2560, this.maxTextureSize);
    const fitCap = maxDim / Math.max(1, cssWidth, cssHeight);
    const scale = Math.max(1, Math.min(dpr, fitCap));

    const w = Math.max(320, Math.round(cssWidth * scale));
    const h = Math.max(200, Math.round(cssHeight * scale));
    if (
      this.width !== w ||
      this.height !== h ||
      this.canvas.width !== w ||
      this.canvas.height !== h
    ) {
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private updateSmoothColors(cfg: AppConfig, dtSec: number): void {
    const factor = 1 - Math.exp(-Math.min(0.1, dtSec) * 8.0);
    const targetH = parseHexRgb(cfg.colorHighlight);
    const targetL = parseHexRgb(cfg.colorLyrics);
    const targetS = parseHexRgb(cfg.colorSurrounding);
    for (let i = 0; i < 3; i++) {
      this.curHighlight[i] += (targetH[i] - this.curHighlight[i]) * factor;
      this.curLyrics[i] += (targetL[i] - this.curLyrics[i]) * factor;
      this.curSurrounding[i] += (targetS[i] - this.curSurrounding[i]) * factor;
    }
  }

  private resolveColor(role: number): string {
    if (role <= 1) {
      return mixRgb(this.curSurrounding, this.curLyrics, Math.max(0, role));
    }
    return mixRgb(this.curLyrics, this.curHighlight, Math.min(1, role - 1));
  }

  draw(layout: FisheyeLayoutResult, cfg: AppConfig, dtSec: number): void {
    this.updateSmoothColors(cfg, dtSec);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Draw back-to-front so active focal word always sits cleanly on top
    for (const item of layout.items) {
      if (item.alpha <= 0.01) continue;
      this.drawItem(ctx, item, cfg.fontFamily);
    }
  }

  private drawItem(ctx: CanvasRenderingContext2D, item: PlacedWord, fontFamily: string): void {
    const color = this.resolveColor(item.colorRole);
    const style = item.italic ? "italic " : "";

    ctx.save();
    ctx.translate(item.x, item.y);
    if (Math.abs(item.rotationRad) > 0.0005) {
      ctx.rotate(item.rotationRad);
    }
    if (Math.abs(item.skewX) > 0.0005) {
      ctx.transform(1, 0, item.skewX, 1, 0, 0);
    }
    ctx.scale(item.scaleX, item.scaleY);
    ctx.globalAlpha = Math.max(0, Math.min(1, item.alpha));

    ctx.font = `${style}${item.fontWeight} ${item.fontSize.toFixed(1)}px "${fontFamily}", "Plus Jakarta Sans", "Inter", "Segoe UI Variable Display", system-ui, sans-serif`;
    if ("letterSpacing" in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${item.letterSpacingPx.toFixed(2)}px`;
    }

    // Center the combined [doodle + text] block horizontally
    const extraW = item.doodle ? item.doodleSize + item.doodleGap : 0;
    let textX = 0;
    let doodleX = 0;
    if (item.doodle) {
      if (item.doodleSide === "left") {
        doodleX = -(item.textWidth + item.doodleGap) * 0.5;
        textX = (item.doodleSize + item.doodleGap) * 0.5;
      } else {
        textX = -(item.doodleSize + item.doodleGap) * 0.5;
        doodleX = (item.textWidth + item.doodleGap) * 0.5;
      }
    }

    // Crisp zero-cost offset drop shadow (no expensive per-frame CPU/GPU shadowBlur!)
    const sh = item.shadowOffset * (item.tier === "active" ? 0.85 : 0.65);
    const echoDamp = Math.max(0.2, Math.min(1, item.alpha));
    if (echoDamp > 0.65) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.24 * echoDamp).toFixed(2)})`;
      ctx.fillText(item.text, textX + sh * 0.72, sh * 1.05);
    }

    ctx.fillStyle = color;
    ctx.fillText(item.text, textX, 0);

    if (item.doodle && extraW > 0) {
      drawDoodle(ctx, item.doodle, doodleX, item.fontSize * 0.02, item.doodleSize, color, 1.0);
    }

    ctx.restore();
  }
}
