---
name: Fisheye Lyrics
description: Obsidian desktop stage design system for the Fisheye Lyrics landing page and showcase surfaces.
colors:
  obsidian-ground: "#09090b"
  obsidian-surface: "#111115"
  obsidian-elevated: "#16161c"
  ink-primary: "#f4f4f6"
  ink-muted: "#a6a6b6"
  ink-quiet: "#9494a4"
  lyric-gold: "#f5efc4"
  lyric-amber: "#d8b442"
  action-white: "#ffffff"
typography:
  display:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "3.625rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  headline-sm:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title-sm:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  mono-label:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  subhead:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.03125rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0em"
  body:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.56
    letterSpacing: "0em"
  body-sm:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "0em"
  ui-md:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.90625rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  ui:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  ui-sm:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.84375rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  caption:
    fontFamily: "Onest, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  btn: "10px"
  card: "12px"
  frame: "16px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "20px"
  lg: "36px"
  xl: "92px"
components:
  button-solid:
    backgroundColor: "{colors.action-white}"
    textColor: "{colors.obsidian-ground}"
    rounded: "{rounded.btn}"
    padding: "12px 22px"
  button-solid-hover:
    backgroundColor: "{colors.lyric-gold}"
    textColor: "{colors.obsidian-ground}"
  button-outline:
    backgroundColor: "rgba(255, 255, 255, 0.02)"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.btn}"
    padding: "12px 20px"
  mood-chip:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  mood-chip-active:
    backgroundColor: "{colors.lyric-gold}"
    textColor: "{colors.obsidian-ground}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  stage-frame:
    backgroundColor: "#121217"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.frame}"
---

# Design System: Fisheye Lyrics

## Overview

**Creative North Star: "The Nocturne Desktop Frame"**

Fisheye Lyrics treats the browser viewport like a quiet Windows desktop framed in deep matte obsidian, letting real-time WebGL2 Kawarp fluid shaders and crisp serif lyric specimens supply all visual energy. The system refuses marketing ornaments—no eyebrow kickers, no gradient headline text, no zero-offset neon halos, and no repetitive icon-card grids.

Surfaces separate through subtle tonal shifts (`#09090b` ground to `#111115` and `#16161c` interactive layers) and crisp `1px` hairline rules (`rgba(255, 255, 255, 0.09)` to `0.17`), keeping focus on the live interactive stage and direct executable downloads.

**Key Characteristics:**
- Deep obsidian ground paired with warm cream-gold focal accents drawn from the default Kinetic Stage palette.
- Self-hosted `Onest` grotesque UI typography contrasted against `Source Serif 4` lyric specimens and `JetBrains Mono` technical readouts.
- Hairline-divided interactive splits, spec ledgers, and smooth exponential ease-out motion (`cubic-bezier(0.16, 1, 0.3, 1)`).

## Colors

A restrained monochrome obsidian palette anchored by one warm gold vocal accent (`#f5efc4` / `#d8b442`) and high-contrast white primary actions.

### Primary & Neutral
- **Obsidian Ground** (`#09090b`): Page canvas and base background behind the top Kawarp fade band.
- **Obsidian Surface** (`#111115`): Toolbars, pipeline inspector panel, specimen frame, and download band.
- **Obsidian Elevated** (`#16161c`): Interactive diagram layer cards and raised controls.
- **Ink Primary** (`#f4f4f6`): Display headlines, active labels, and primary copy.
- **Ink Muted** (`#a6a6b6`): Section introductions, descriptions, and navigation links.
- **Ink Quiet** (`#9494a4`): Technical metadata, file-size notes, and footer attribution (kept above `4.5:1` contrast).
- **Lyric Gold** (`#f5efc4`) & **Lyric Amber** (`#d8b442`): Active lyric highlights, active mood pills, hover fill on solid CTAs, and active diagram borders.

**The Single-Luminance Stage Rule.** Keep page chrome neutral obsidian so the live WebGL2 Kawarp stage carries all saturated color on the screen.

## Typography

**Display / Body / Specimen / Label-Mono Fonts:** Self-hosted `Onest` (weights `400`–`800`), `Source Serif 4` (`400`–`700`, normal & italic) for lyric previews, and `JetBrains Mono` (`400`–`600`) for tabular specs and file sizes.

### Hierarchy
- **Display** (`Onest` `800`, `clamp(38px, 4.8vw, 62px)`, line-height `1.03`, tracking `-0.03em`): Centered hero statement.
- **Headline** (`Onest` `800`, `clamp(28px, 3.2vw, 38px)`, line-height `1.12`, tracking `-0.028em`): Section headings with `text-wrap: balance`.
- **Specimen** (`Source Serif 4` `700`, `clamp(32px, 4.2vw, 54px)`, line-height `1.04`): Live karaoke stage lyrics and interactive 30-style kinetic specimens.
- **Body** (`Onest` `400`, `16px`–`17px`, line-height `1.56`, max `62ch`–`70ch`): Clear explanatory prose and FAQ answers.
- **Mono Label** (`JetBrains Mono` `500`–`600`, `11px`–`13px`, tabular-nums): Timestamps, executable sizes, and baked-in default ledger values.

## Layout

Centered single-column container (`max-width: 1120px`, `28px` horizontal padding) separated by full-width hairline band dividers (`92px` top padding above headings, `32px` below). Below the hero stage, content alternates between an asymmetric `0.92fr / 1.08fr` interactive pipeline split, a full-width kinetic specimen frame, a two-column hairline specification ledger (collapsing to `1fr` at `900px`), and a hairline FAQ list.

## Elevation & Depth

Elevation relies primarily on tonal layering (`#09090b` → `#111115` → `#16161c`) and `1px` hairline borders rather than floating shadows. Only the main desktop stage frame carries a downward ambient shadow (`0 28px 70px rgba(0, 0, 0, 0.62)`) to anchor the live WebGL2 window.

## Shapes

Consistent crisp rounding: `16px` on outer stage and inspector frames, `12px` on inner album cards and layer rows, `10px` on primary and secondary action buttons, and `999px` pills on compact mood selectors, style chips, and the stage hover control pill.

## Components

- **Primary Solid Button (`button-solid`)**: `#ffffff` background, `#09090b` bold label, `10px` radius, `12px 22px` padding; transitions background to `#f5efc4` and lifts `-1px` on hover.
- **Outline Button (`button-outline`)**: `rgba(255, 255, 255, 0.02)` fill with `1px solid rgba(255, 255, 255, 0.17)` border, `10px` radius, `12px 20px` padding; brightens border on hover.
- **Interactive Stage Frame (`stage-frame`)**: `16px` rounded container housing the live WebGL2 Kawarp canvas, `215px` album cover card, `Source Serif 4` karaoke lines with inline SVG icons, top-edge play/pause control pill, and bottom mood-switcher toolbar.
- **Hairline Specification Ledger (`ledger`)**: Two-column border-divided key/value table pairing plain setting names with `JetBrains Mono` tabular values.

## Do's and Don'ts

### Do:
- **Do** self-host WOFF2 fonts in `landing/fonts/` (`Onest`, `Source Serif 4`, `JetBrains Mono`) so standalone and offline opens render identically.
- **Do** keep muted/quiet text at `#9494a4` or lighter on `#09090b` to preserve `≥ 4.5:1` contrast.
- **Do** use crisp inline SVGs (`stroke="currentColor"`) for all UI and lyric doodle icons.

### Don't:
- **Don't** add eyebrow/kicker labels above headings, gradient headline text, zero-offset colored neon halos, or section numbers (`01 / 02 / 03`).
- **Don't** invent synthetic testimonials, user counts, or performance claims not grounded in `PRODUCT.md`.
