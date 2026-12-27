import type { AnimationStyle, AppConfig } from "../../types";
import { matchDoodle, type DoodleKind } from "../doodleIcons";
import type { FisheyeTimingState, TimedWordSlot } from "./timing";

export type ResolvedKineticStyle = Exclude<AnimationStyle, "auto_mix">;

const MIX_ROTATION: ResolvedKineticStyle[] = [
  "fisheye_visual",
  "slant",
  "elastic",
  "fisheye",
  "stomp",
  "glide",
  "recoil",
  "ship",
  "flex",
  "warp",
  "mosaic",
  "torque",
  "clippings",
  "storyboard",
  "echo",
  "rush",
  "silver_type",
  "scatter",
  "iris",
  "prism",
  "broadside",
  "highlighter",
  "cutscene",
  "reel",
  "hinge",
  "follow_focus",
  "typeset",
  "portal",
];

function resolveKineticStyle(cfg: AppConfig, slot: TimedWordSlot): ResolvedKineticStyle {
  if (cfg.animationStyle !== "auto_mix") {
    return cfg.animationStyle;
  }
  // Deterministic non-repeating rotation per lyric line so scrubbing stays consistent
  const li = Math.max(0, slot.lineIndex);
  const hash = (li * 7 + 3) % MIX_ROTATION.length;
  return MIX_ROTATION[hash];
}

function easeOutBack(t: number): number {
  const c1 = 1.65;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

export interface PlacedWord {
  text: string;
  tier: "exiting" | "tier1" | "tier2" | "active";
  x: number;
  y: number;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  scaleX: number;
  scaleY: number;
  rotationRad: number;
  skewX: number;
  letterSpacingPx: number;
  alpha: number;
  /** 0 = colorSurrounding, 1 = colorLyrics, 2 = colorHighlight */
  colorRole: number;
  doodle: DoodleKind | null;
  doodleSide: "left" | "right";
  doodleSize: number;
  doodleGap: number;
  textWidth: number;
  shadowOffset: number;
}

export interface FisheyeLayoutResult {
  items: PlacedWord[];
  /** Focal lens pole in GL UV coordinates (0..1, Y-up). */
  focalUvGl: [number, number];
  /** Relative optical fisheye strength multiplier for the active kinetic style. */
  distortionFactor: number;
  /** Name of the currently resolved kinetic style. */
  resolvedStyle: ResolvedKineticStyle;
  /** True when showing idle/instrumental fallback headline. */
  isFallback: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic subtle italic toggle matching VoxelVerse's alternating rhythm. */
function isWordItalic(slot: TimedWordSlot, cfg: AppConfig): boolean {
  if (cfg.italicMode === "italic") return true;
  if (cfg.italicMode === "upright") return false;
  // "alternating": subtle editorial rhythm across consecutive words
  return slot.wordIndexGlobal % 3 === 1;
}

function buildFontString(
  weight: number,
  sizePx: number,
  italic: boolean,
  fontFamily: string
): string {
  const style = italic ? "italic " : "";
  return `${style}${weight} ${sizePx.toFixed(1)}px "${fontFamily}", "Plus Jakarta Sans", "Inter", "Segoe UI Variable Display", system-ui, sans-serif`;
}

function measureWordWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  sizePx: number,
  italic: boolean,
  fontFamily: string,
  trackingEm: number
): number {
  ctx.font = buildFontString(weight, sizePx, italic, fontFamily);
  // Use native letterSpacing when available (Chromium/WebView2 supports it)
  const trackingPx = sizePx * trackingEm;
  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof ctxWithSpacing.letterSpacing === "string") {
    ctxWithSpacing.letterSpacing = `${trackingPx.toFixed(2)}px`;
    return ctx.measureText(text).width;
  }
  const baseW = ctx.measureText(text).width;
  const charCount = Array.from(text).length;
  return baseW + Math.max(0, charCount - 1) * trackingPx;
}

function pickDoodleSide(slot: TimedWordSlot, text: string): "left" | "right" {
  const clean = text.toLowerCase().replace(/[^\p{L}]/gu, "");
  // Match iconic VoxelVerse pairings when recognizable, otherwise alternate harmoniously
  if (
    clean === "dance" ||
    clean === "stars" ||
    clean === "star" ||
    clean === "butterflies" ||
    clean === "butterfly"
  ) {
    return "left";
  }
  if (clean === "rain" || clean === "city" || clean === "fly" || clean === "wing") {
    return "right";
  }
  return slot.wordIndexGlobal % 2 === 0 ? "left" : "right";
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  desiredSize: number,
  minSize: number,
  maxWidth: number,
  weight: number,
  italic: boolean,
  fontFamily: string,
  trackingEm: number,
  hasDoodle: boolean,
  doodleScale: number,
  doodleGapRatio: number
): { size: number; textWidth: number; doodleSize: number; doodleGap: number } {
  let size = desiredSize;
  const factor = hasDoodle ? doodleScale + doodleGapRatio : 0;
  let w = measureWordWidth(ctx, text, weight, size, italic, fontFamily, trackingEm);
  const totalW = w + size * factor;
  if (totalW > maxWidth && totalW > 1) {
    const ratio = maxWidth / totalW;
    size = Math.max(minSize, size * ratio);
    w = measureWordWidth(ctx, text, weight, size, italic, fontFamily, trackingEm);
  }
  return {
    size,
    textWidth: w,
    doodleSize: hasDoodle ? size * doodleScale : 0,
    doodleGap: hasDoodle ? size * doodleGapRatio : 0,
  };
}

/**
 * Computes the exact 3-tier VoxelVerse Fisheye Visual layout:
 *   Tier 1 (top, small, vertically foreshortened over the upper lens dome)
 *   Tier 2 (middle, medium, transitioning upward from the focal slot)
 *   -- optical focal pole sits right in the gap between Tier 2 and Tier 3 --
 *   Tier 3 (bottom, massive, razor-sharp dominant active word with smile curvature)
 */
export function computeFisheyeLayout(
  ctx: CanvasRenderingContext2D,
  timing: FisheyeTimingState,
  w: number,
  h: number,
  cfg: AppConfig,
  fallbackTitle: string,
  fallbackArtist: string,
  timeSec: number
): FisheyeLayoutResult {
  const splitActive = cfg.layout === "split" && cfg.showAlbumCard;
  const cx = splitActive ? w * 0.69 : w * 0.5;
  const cy = h * 0.5;

  const scale = clamp(cfg.textScale, 0.65, 1.35) * (splitActive ? 0.80 : 1.0);
  const supportScale = clamp(cfg.supportingScale, 0.6, 1.4);
  const widthFactor = clamp(cfg.textWidth, 0.55, 1.15);
  const base = Math.min(w, h) * scale;
  const maxTier3Width = (splitActive ? w * 0.48 : w * 0.74) * widthFactor;
  const maxTier2Width = maxTier3Width * 0.68;
  const maxTier1Width = maxTier3Width * 0.46;

  // Optical lens center sits cleanly between Tier 2 and Tier 3 (canvas Y top-down).
  const focalYCanvas = cy - base * 0.045;
  const focalUvGl: [number, number] = [cx / Math.max(1, w), 1.0 - focalYCanvas / Math.max(1, h)];

  const weight = clamp(Math.round(cfg.fontWeight / 100) * 100, 400, 900);
  const trackingActive = -0.024;
  const trackingSupport = -0.015;
  const showDoodles = cfg.mode === "fisheye_visual" && cfg.showDoodleIcons;

  // Fallback when no lyrics are loaded yet
  if (!timing.hasLyrics || !timing.active) {
    const breathe = 1.0 + Math.sin(timeSec * 1.4) * 0.018;
    const headline = fallbackTitle || "Play music to begin";
    const items: PlacedWord[] = [];

    if (fallbackArtist) {
      const fArtist = fitFontSize(
        ctx,
        fallbackArtist,
        base * 0.085 * supportScale,
        14,
        maxTier2Width,
        Math.max(500, weight - 200),
        false,
        cfg.fontFamily,
        trackingSupport,
        false,
        0,
        0
      );
      items.push({
        text: fallbackArtist,
        tier: "tier2",
        x: cx,
        y: cy - base * 0.145,
        fontSize: fArtist.size,
        fontWeight: Math.max(500, weight - 200),
        italic: false,
        scaleX: 1.0,
        scaleY: 0.9,
        rotationRad: 0,
        skewX: 0,
        letterSpacingPx: fArtist.size * trackingSupport,
        alpha: 0.78,
        colorRole: 1,
        doodle: null,
        doodleSide: "left",
        doodleSize: 0,
        doodleGap: 0,
        textWidth: fArtist.textWidth,
        shadowOffset: Math.max(1.5, fArtist.size * 0.03),
      });
    }

    const fHead = fitFontSize(
      ctx,
      headline,
      base * 0.21 * breathe,
      28,
      maxTier3Width,
      weight,
      false,
      cfg.fontFamily,
      trackingActive,
      false,
      0,
      0
    );
    items.push({
      text: headline,
      tier: "active",
      x: cx,
      y: cy + base * 0.115,
      fontSize: fHead.size,
      fontWeight: weight,
      italic: false,
      scaleX: 1.0,
      scaleY: 1.0,
      rotationRad: 0,
      skewX: 0,
      letterSpacingPx: fHead.size * trackingActive,
      alpha: 0.96,
      colorRole: 2,
      doodle: null,
      doodleSide: "left",
      doodleSize: 0,
      doodleGap: 0,
      textWidth: fHead.textWidth,
      shadowOffset: Math.max(2, fHead.size * 0.032),
    });

    if (timing.isInstrumental) {
      const fInst = fitFontSize(
        ctx,
        "Instrumental",
        base * 0.068 * supportScale,
        14,
        maxTier1Width,
        600,
        true,
        cfg.fontFamily,
        0,
        false,
        0,
        0
      );
      items.push({
        text: "Instrumental",
        tier: "tier1",
        x: cx,
        y: cy - base * 0.255,
        fontSize: fInst.size,
        fontWeight: 600,
        italic: true,
        scaleX: 1.0,
        scaleY: 0.85,
        rotationRad: 0,
        skewX: 0,
        letterSpacingPx: 0,
        alpha: 0.56,
        colorRole: 0,
        doodle: null,
        doodleSide: "left",
        doodleSize: 0,
        doodleGap: 0,
        textWidth: fInst.textWidth,
        shadowOffset: 1,
      });
    }

    return { items, focalUvGl, distortionFactor: 0.75, resolvedStyle: "fisheye", isFallback: true };
  }

  const activeStyle = resolveKineticStyle(cfg, timing.active);
  const styleDoodles =
    showDoodles &&
    (activeStyle === "fisheye_visual" ||
      activeStyle === "elastic" ||
      activeStyle === "ship" ||
      activeStyle === "glide");

  // Optical lens strength varies per style so the wallpaper feels alive & varied
  const distortionFactor =
    activeStyle === "fisheye_visual" || activeStyle === "fisheye" || activeStyle === "iris"
      ? 1.0
      : activeStyle === "flex" || activeStyle === "warp" || activeStyle === "portal"
      ? 0.58
      : activeStyle === "ship" || activeStyle === "torque" || activeStyle === "echo"
      ? 0.36
      : activeStyle === "elastic" || activeStyle === "constellation" || activeStyle === "scatter" || activeStyle === "follow_focus"
      ? 0.24
      : 0.0;

  // Canonical VoxelVerse 3-tier vertical anchors
  const yExit = cy - base * 0.375;
  const yT1 = cy - base * 0.295;
  const yT2 = cy - base * 0.180;
  const yT3 = cy + base * 0.132;
  const yEnter = cy + base * 0.235;

  // Target font heights (scaled carefully to match `in / the / leopard` and `Dance / under / stars`)
  const szT1 = base * 0.094 * supportScale;
  const szT2 = base * 0.164 * supportScale;
  const szT3 = base * 0.345;

  const p = timing.transitionProgress; // 0 -> 1 during word swap
  const invP = 1 - p;
  const bounce = easeOutBack(p);
  const dirSign = timing.active.wordIndexGlobal % 2 === 0 ? 1 : -1;

  // Style-specific per-frame motion transforms (all crisp vector transforms, zero blur!)
  let activeOffsetX = 0;
  let activeOffsetY = lerp(base * 0.105, 0, p);
  let activeScaleX = 1.0;
  let activeScaleY = 1.0;
  let activeRot = 0;
  let activeSkew = 0;
  let supportOffsetX = 0;
  let tier1OffsetX = 0;
  let tier2OffsetX = 0;
  let supportRot = 0;
  let supportSkew = 0;
  // Per-style tracking (letter spacing) and italic override for the active word
  let activeTrack = trackingActive;
  let supportTrack = trackingSupport;
  let forceItalic: boolean | null = null;
  // Deterministic pseudo-random scatter values per word
  const scatterSeed = timing.active.wordIndexGlobal * 12.9898;
  const scatterX = Math.sin(scatterSeed) * base * 0.3;
  const scatterY = Math.cos(scatterSeed * 1.7) * base * 0.2;
  const scatterRot = Math.sin(scatterSeed * 2.3) * 0.28;

  switch (activeStyle) {
    case "slant": {
      activeRot = lerp(-0.22, -0.095, p) * dirSign;
      activeSkew = lerp(-0.14, -0.06, p) * dirSign;
      activeOffsetX = lerp(dirSign * base * 0.16, 0, p);
      activeOffsetY = lerp(base * 0.06, 0, p);
      supportRot = -0.065 * dirSign;
      supportSkew = -0.04 * dirSign;
      supportOffsetX = lerp(-dirSign * base * 0.06, -dirSign * base * 0.025, p);
      break;
    }
    case "elastic": {
      const pop = clamp(bounce, 0.72, 1.18);
      activeScaleX = lerp(1.22, 1.0, p) * (0.94 + pop * 0.06);
      activeScaleY = lerp(0.68, 1.0, p) * (0.92 + pop * 0.08);
      activeOffsetY = lerp(base * 0.075, 0, p);
      break;
    }
    case "stomp": {
      // Punchy drop-in from above with crisp settle
      activeOffsetY = lerp(-base * 0.18, 0, bounce);
      activeScaleX = 1.0 + Math.sin(invP * Math.PI) * 0.11;
      activeScaleY = 1.0 - Math.sin(invP * Math.PI) * 0.08;
      break;
    }
    case "recoil": {
      activeOffsetX = lerp(-dirSign * base * 0.24, 0, bounce);
      activeOffsetY = 0;
      activeRot = lerp(-dirSign * 0.075, 0, p);
      supportOffsetX = lerp(dirSign * base * 0.09, 0, p);
      break;
    }
    case "glide": {
      activeOffsetX = lerp(dirSign * base * 0.22, -dirSign * base * 0.025 * timing.wordProgress, p);
      activeOffsetY = lerp(base * 0.035, 0, p);
      supportOffsetX = -dirSign * base * 0.045 * (0.3 + timing.wordProgress * 0.7);
      break;
    }
    case "ship": {
      const sway = Math.sin(timeSec * 1.9 + timing.active.wordIndexGlobal * 0.7);
      activeRot = sway * 0.045 + lerp(dirSign * 0.08, 0, p);
      activeOffsetY = lerp(base * 0.085, sway * base * 0.015, p);
      activeOffsetX = sway * base * 0.022;
      supportRot = -sway * 0.028;
      break;
    }
    case "flex": {
      activeScaleX = lerp(0.76, 1.06, p) - Math.sin(timing.wordProgress * Math.PI) * 0.04;
      activeScaleY = lerp(1.22, 0.96, p) + Math.sin(timing.wordProgress * Math.PI) * 0.04;
      activeSkew = Math.sin(timeSec * 1.4) * 0.035;
      activeOffsetY = lerp(base * 0.075, 0, p);
      break;
    }
    case "mosaic": {
      tier1OffsetX = lerp(-base * 0.22, -base * 0.15, p);
      tier2OffsetX = lerp(base * 0.22, base * 0.14, p);
      activeOffsetX = lerp(-dirSign * base * 0.18, -dirSign * base * 0.04, p);
      activeOffsetY = lerp(base * 0.06, 0, p);
      activeRot = lerp(dirSign * 0.04, 0, p);
      break;
    }
    case "hinge": {
      activeRot = lerp(dirSign * 0.30, 0, bounce);
      activeOffsetX = lerp(dirSign * base * 0.09, 0, bounce);
      activeOffsetY = lerp(base * 0.11, 0, p);
      supportRot = lerp(-dirSign * 0.08, 0, p);
      break;
    }
    case "warp": {
      activeScaleX = lerp(0.52, 1.0, bounce);
      activeScaleY = lerp(1.24, 1.0, p) + Math.sin(timeSec * 2.2) * 0.03;
      activeSkew = lerp(dirSign * 0.28, 0, p) + Math.sin(timeSec * 1.6) * 0.02;
      activeOffsetY = lerp(base * 0.1, 0, p);
      break;
    }
    case "constellation": {
      const twinkle = Math.sin(timeSec * 3.1 + timing.active.wordIndexGlobal * 1.3);
      activeScaleX = 1.0 + twinkle * 0.03;
      activeScaleY = 1.0 - twinkle * 0.02;
      activeOffsetY = lerp(base * 0.08, 0, p) + twinkle * base * 0.012;
      activeRot = Math.sin(timeSec * 1.4 + timing.active.wordIndexGlobal) * 0.022;
      break;
    }
    case "torque": {
      activeRot = lerp(dirSign * 0.56, 0, bounce);
      activeOffsetX = lerp(dirSign * base * 0.16, 0, bounce);
      activeOffsetY = lerp(base * 0.07, 0, p);
      activeScaleX = lerp(0.78, 1.0, p);
      supportRot = lerp(-dirSign * 0.12, 0, p);
      break;
    }
    case "clippings": {
      activeOffsetX = lerp(-dirSign * base * 0.46, 0, bounce);
      activeSkew = lerp(-dirSign * 0.2, 0, p);
      activeOffsetY = lerp(base * 0.05, 0, p);
      activeScaleX = lerp(1.12, 1.0, p);
      supportOffsetX = lerp(dirSign * base * 0.14, 0, p);
      break;
    }
    case "storyboard": {
      activeScaleX = lerp(0.68, 1.0, bounce);
      activeScaleY = lerp(1.16, 1.0, bounce);
      activeOffsetY = lerp(base * 0.13, 0, p);
      activeRot = lerp(dirSign * 0.07, 0, bounce);
      supportOffsetX = lerp(-dirSign * base * 0.1, 0, p);
      break;
    }
    case "echo": {
      const pulse = Math.sin(p * Math.PI);
      activeScaleX = 1.0 + pulse * 0.16;
      activeScaleY = 1.0 + pulse * 0.1;
      activeOffsetX = Math.sin(timeSec * 2.6) * base * 0.022;
      activeOffsetY = lerp(base * 0.07, 0, p);
      supportOffsetX = Math.sin(timeSec * 2.6 + 0.8) * base * 0.03;
      break;
    }
    case "rush": {
      activeOffsetX = lerp(dirSign * base * 0.52, 0, bounce);
      activeSkew = lerp(dirSign * 0.24, 0, p);
      activeScaleX = lerp(1.22, 1.0, p);
      activeOffsetY = lerp(base * 0.04, 0, p);
      supportOffsetX = lerp(-dirSign * base * 0.2, 0, p);
      break;
    }
    case "silver_type": {
      activeTrack = 0.085;
      supportTrack = 0.06;
      forceItalic = false;
      activeScaleX = lerp(0.94, 1.0, p);
      activeScaleY = 1.04;
      activeOffsetY = lerp(base * 0.05, 0, p);
      break;
    }
    case "script": {
      forceItalic = true;
      activeTrack = 0.0;
      supportTrack = 0.0;
      activeRot = lerp(-dirSign * 0.07, 0, p);
      activeOffsetY = lerp(base * 0.06, 0, p);
      activeScaleX = 1.05;
      activeScaleY = 1.05;
      break;
    }
    case "scatter": {
      activeOffsetX = lerp(scatterX, 0, bounce);
      activeOffsetY = lerp(scatterY + base * 0.06, 0, bounce);
      activeRot = lerp(scatterRot, 0, bounce);
      activeScaleX = lerp(0.7, 1.0, bounce);
      activeScaleY = lerp(0.7, 1.0, bounce);
      break;
    }
    case "iris": {
      activeScaleX = lerp(0.14, 1.0, bounce);
      activeScaleY = lerp(0.14, 1.0, bounce);
      activeOffsetY = lerp(base * 0.05, 0, p);
      activeRot = lerp(dirSign * 0.12, 0, p);
      break;
    }
    case "prism": {
      activeSkew = lerp(dirSign * 0.26, 0, p) + Math.sin(timeSec * 1.8) * 0.025;
      activeOffsetX = lerp(dirSign * base * 0.2, 0, bounce);
      activeScaleY = lerp(0.86, 1.0, p);
      activeOffsetY = lerp(base * 0.06, 0, p);
      supportSkew = -Math.sin(timeSec * 1.8) * 0.03;
      supportOffsetX = lerp(-dirSign * base * 0.08, 0, p);
      break;
    }
    case "broadside": {
      activeTrack = 0.04;
      supportTrack = 0.03;
      forceItalic = false;
      activeScaleX = lerp(1.34, 1.0, bounce);
      activeOffsetX = lerp(dirSign * base * 0.34, 0, bounce);
      activeOffsetY = lerp(base * 0.05, 0, p);
      break;
    }
    case "highlighter": {
      activeScaleX = lerp(1.14, 1.0, bounce);
      activeScaleY = lerp(0.58, 1.0, bounce);
      activeOffsetY = lerp(base * 0.09, 0, p);
      activeSkew = lerp(-dirSign * 0.1, 0, p);
      break;
    }
    case "cutscene": {
      const slam = clamp(p * p * 1.6, 0, 1);
      activeScaleX = lerp(1.46, 1.0, slam);
      activeScaleY = lerp(1.46, 1.0, slam);
      activeRot = lerp(dirSign * 0.14, 0, slam);
      activeOffsetY = lerp(-base * 0.1, 0, slam);
      activeSkew = lerp(dirSign * 0.12, 0, slam);
      break;
    }
    case "reel": {
      activeOffsetY = lerp(-base * 0.34, 0, bounce);
      activeScaleY = lerp(0.82, 1.0, p);
      activeRot = lerp(dirSign * 0.05, 0, p);
      tier2OffsetX = Math.sin(timeSec * 1.2) * base * 0.02;
      break;
    }
    case "follow_focus": {
      activeOffsetX = lerp(dirSign * base * 0.32, 0, bounce);
      activeScaleX = lerp(0.9, 1.0, p) + Math.sin(timing.wordProgress * Math.PI) * 0.03;
      activeScaleY = lerp(0.9, 1.0, p) + Math.sin(timing.wordProgress * Math.PI) * 0.02;
      activeRot = lerp(dirSign * 0.05, 0, p);
      supportOffsetX = lerp(-dirSign * base * 0.06, 0, p);
      break;
    }
    case "typeset": {
      activeTrack = 0.03;
      supportTrack = 0.025;
      forceItalic = false;
      activeScaleX = lerp(1.08, 1.0, p);
      activeOffsetY = lerp(-base * 0.05, 0, p);
      break;
    }
    case "portal": {
      activeScaleX = lerp(1.9, 1.0, bounce);
      activeScaleY = lerp(0.2, 1.0, bounce);
      activeRot = lerp(dirSign * 0.42, 0, bounce);
      activeOffsetY = lerp(base * 0.08, 0, p);
      break;
    }
    case "fisheye_visual":
    case "fisheye":
    default: {
      activeOffsetY = lerp(yEnter - yT3, 0, p);
      break;
    }
  }

  const items: PlacedWord[] = [];

  // ── Exiting word (briefly fades upward off Tier 1 during transition) ──
  if (timing.exiting && p < 0.96) {
    const slot = timing.exiting;
    const italic = isWordItalic(slot, cfg);
    const doodle = styleDoodles ? matchDoodle(slot.text) : null;
    const fitted = fitFontSize(
      ctx,
      slot.text,
      lerp(szT1, szT1 * 0.72, p),
      10,
      maxTier1Width,
      Math.max(600, weight - 100),
      italic,
      cfg.fontFamily,
      trackingSupport,
      !!doodle,
      0.72,
      0.22
    );
    items.push({
      text: slot.text,
      tier: "exiting",
      x: cx + supportOffsetX,
      y: lerp(yT1, yExit, p),
      fontSize: fitted.size,
      fontWeight: Math.max(600, weight - 100),
      italic,
      scaleX: 1.0,
      scaleY: lerp(0.80, 0.62, p),
      rotationRad: supportRot,
      skewX: supportSkew,
      letterSpacingPx: fitted.size * trackingSupport,
      alpha: (1 - p) * 0.52,
      colorRole: 0,
      doodle,
      doodleSide: pickDoodleSide(slot, slot.text),
      doodleSize: fitted.doodleSize,
      doodleGap: fitted.doodleGap,
      textWidth: fitted.textWidth,
      shadowOffset: Math.max(1, fitted.size * 0.022),
    });
  }

  // ── Tier 1 (top supporting word, gliding up from Tier 2) ──
  if (timing.tier1) {
    const slot = timing.tier1;
    const italic = forceItalic ?? isWordItalic(slot, cfg);
    const doodle = styleDoodles ? matchDoodle(slot.text) : null;
    const curWeight = Math.max(600, weight - 100);
    const fitted = fitFontSize(
      ctx,
      slot.text,
      lerp(szT2, szT1, p),
      12,
      lerp(maxTier2Width, maxTier1Width, p),
      curWeight,
      italic,
      cfg.fontFamily,
      trackingSupport,
      !!doodle,
      0.78,
      0.24
    );
    items.push({
      text: slot.text,
      tier: "tier1",
      x: cx + supportOffsetX * 1.15 + tier1OffsetX,
      y: lerp(yT2, yT1, p),
      fontSize: fitted.size,
      fontWeight: curWeight,
      italic,
      scaleX: lerp(1.0, 1.03, p),
      scaleY: lerp(0.90, 0.80, p),
      rotationRad: supportRot,
      skewX: supportSkew,
      letterSpacingPx: fitted.size * trackingSupport,
      alpha: lerp(0.92, 0.84, p),
      colorRole: lerp(1, 0, p),
      doodle,
      doodleSide: pickDoodleSide(slot, slot.text),
      doodleSize: fitted.doodleSize,
      doodleGap: fitted.doodleGap,
      textWidth: fitted.textWidth,
      shadowOffset: Math.max(1.2, fitted.size * 0.024),
    });
  }

  // Tier 2 moves swiftly out of the focal lane FIRST (`pFast`) so it NEVER collides
  // on top of the incoming active word (fixes `Whole` / `animal` overlap!)
  const pFast = Math.min(1, 1 - Math.pow(1 - clamp(p, 0, 1), 3.6));
  const pEnter = clamp((p - 0.08) / 0.92, 0, 1);
  const pEnterEased = 1 - Math.pow(1 - pEnter, 3);

  // ── Tier 2 (middle transitioning word, gliding swiftly up from active focal slot) ──
  if (timing.tier2) {
    const slot = timing.tier2;
    const italic = forceItalic ?? isWordItalic(slot, cfg);
    const doodle = styleDoodles ? matchDoodle(slot.text) : null;
    const fitted = fitFontSize(
      ctx,
      slot.text,
      lerp(szT3 * 0.62, szT2, pFast),
      18,
      lerp(maxTier3Width * 0.78, maxTier2Width, pFast),
      weight,
      italic,
      cfg.fontFamily,
      lerp(trackingActive, supportTrack, pFast),
      !!doodle,
      0.86,
      0.24
    );
    // Lift immediately into the middle gap (starts higher than yT3 to stay clear of active word)
    const startY = lerp(yT3 - base * 0.16, yT2, pFast);
    items.push({
      text: slot.text,
      tier: "tier2",
      x: cx + supportOffsetX * 0.65 + tier2OffsetX,
      y: startY,
      fontSize: fitted.size,
      fontWeight: weight,
      italic,
      scaleX: 1.0,
      scaleY: lerp(0.95, 0.87, pFast),
      rotationRad: supportRot * 0.8,
      skewX: supportSkew * 0.8,
      letterSpacingPx: fitted.size * lerp(activeTrack, supportTrack, pFast),
      alpha: lerp(0.32, 0.90, pFast),
      colorRole: lerp(2, 1, pFast),
      doodle,
      doodleSide: pickDoodleSide(slot, slot.text),
      doodleSize: fitted.doodleSize,
      doodleGap: fitted.doodleGap,
      textWidth: fitted.textWidth,
      shadowOffset: Math.max(1.5, fitted.size * 0.026),
    });
  }

  // ── Tier 3 (active dominant focal word) ──
  {
    const slot = timing.active;
    const italic = forceItalic ?? isWordItalic(slot, cfg);
    const doodle = styleDoodles ? matchDoodle(slot.text) : null;
    const settleZoom = lerp(0.88, 1.0, pEnterEased) * (1.0 + Math.sin(timing.wordProgress * Math.PI) * 0.014);
    const fitted = fitFontSize(
      ctx,
      slot.text,
      szT3 * settleZoom,
      26,
      maxTier3Width,
      weight,
      italic,
      cfg.fontFamily,
      activeTrack,
      !!doodle,
      0.88,
      0.24
    );
    // Clamp stomp offset slightly so it never overlaps Tier 2 either
    const safeOffsetY = activeStyle === "stomp"
      ? Math.max(-base * 0.11, activeOffsetY)
      : activeOffsetY;
    items.push({
      text: slot.text,
      tier: "active",
      x: cx + activeOffsetX,
      y: yT3 + safeOffsetY,
      fontSize: fitted.size,
      fontWeight: weight,
      italic,
      scaleX: activeScaleX,
      scaleY: activeScaleY,
      rotationRad: activeRot,
      skewX: activeSkew,
      letterSpacingPx: fitted.size * activeTrack,
      alpha: clamp(pEnterEased * 1.35, 0.0, 1.0),
      colorRole: 2,
      doodle,
      doodleSide: pickDoodleSide(slot, slot.text),
      doodleSize: fitted.doodleSize,
      doodleGap: fitted.doodleGap,
      textWidth: fitted.textWidth,
      shadowOffset: Math.max(1.8, fitted.size * 0.028),
    });
  }

  return { items, focalUvGl, distortionFactor, resolvedStyle: activeStyle, isFallback: false };
}
