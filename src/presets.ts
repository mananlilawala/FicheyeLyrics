import type { ColorPreset, SyncedLyrics } from "./types";

export const COLOR_PRESETS: ColorPreset[] = [
  {
    id: "gold",
    label: "Gold",
    highlight: "#F5EFC4",
    lyrics: "#D8B442",
    surrounding: "#BC9834",
    bgPrimary: "#EBC852",
    bgSecondary: "#A81620",
    bgDeep: "#250826",
  },
  {
    id: "violet",
    label: "Violet",
    highlight: "#EFE6FF",
    lyrics: "#B794FF",
    surrounding: "#8F6FD1",
    bgPrimary: "#A66CF5",
    bgSecondary: "#5A248F",
    bgDeep: "#140928",
  },
  {
    id: "magenta",
    label: "Magenta",
    highlight: "#FFE6F0",
    lyrics: "#EC82BC",
    surrounding: "#BE5F95",
    bgPrimary: "#E252A5",
    bgSecondary: "#7A1D66",
    bgDeep: "#1D0720",
  },
  {
    id: "cyan",
    label: "Cyan",
    highlight: "#E2FEFF",
    lyrics: "#5ADCE6",
    surrounding: "#3B9EA8",
    bgPrimary: "#1FE7E8",
    bgSecondary: "#006996",
    bgDeep: "#071826",
  },
  {
    id: "lime",
    label: "Lime",
    highlight: "#F1FFDD",
    lyrics: "#A6DB5B",
    surrounding: "#6DA13E",
    bgPrimary: "#C1D868",
    bgSecondary: "#2C7D22",
    bgDeep: "#0D1E10",
  },
  {
    id: "blue",
    label: "Blue",
    highlight: "#E5F2FF",
    lyrics: "#7EB8FF",
    surrounding: "#4E82C4",
    bgPrimary: "#8ED5FF",
    bgSecondary: "#1E52B5",
    bgDeep: "#08122A",
  },
  {
    id: "red",
    label: "Red",
    highlight: "#FFF0E6",
    lyrics: "#F57D6A",
    surrounding: "#C4574D",
    bgPrimary: "#FFB899",
    bgSecondary: "#B3242C",
    bgDeep: "#24080E",
  },
  {
    id: "jade",
    label: "Jade",
    highlight: "#E4FFF4",
    lyrics: "#6CE0A5",
    surrounding: "#429E76",
    bgPrimary: "#7DE59E",
    bgSecondary: "#007368",
    bgDeep: "#061E19",
  },
  {
    id: "orange",
    label: "Orange",
    highlight: "#FFF1DC",
    lyrics: "#F5A542",
    surrounding: "#C27528",
    bgPrimary: "#FEBE55",
    bgSecondary: "#B53814",
    bgDeep: "#240E0C",
  },
  {
    id: "yellow",
    label: "Yellow",
    highlight: "#FFFCD6",
    lyrics: "#E0D14E",
    surrounding: "#AD9A2D",
    bgPrimary: "#DECE56",
    bgSecondary: "#8C5806",
    bgDeep: "#201808",
  },
  {
    id: "orchid",
    label: "Orchid",
    highlight: "#FFEBF8",
    lyrics: "#E59AE0",
    surrounding: "#B56AB0",
    bgPrimary: "#FFADE0",
    bgSecondary: "#8A329E",
    bgDeep: "#1B0924",
  },
  {
    id: "green",
    label: "Green",
    highlight: "#EAFFE9",
    lyrics: "#88DB6F",
    surrounding: "#4C9C57",
    bgPrimary: "#ABDE7A",
    bgSecondary: "#007845",
    bgDeep: "#081E12",
  },
  {
    id: "obsidian_lime",
    label: "Obsidian Lime",
    highlight: "#F4FFE0",
    lyrics: "#B7F542",
    surrounding: "#78B82A",
    bgPrimary: "#A3E635",
    bgSecondary: "#1B4332",
    bgDeep: "#070B08",
  },
  {
    id: "midnight_rose",
    label: "Midnight Rose",
    highlight: "#FFF0F3",
    lyrics: "#FB7185",
    surrounding: "#C84B6B",
    bgPrimary: "#F43F5E",
    bgSecondary: "#4C1D3D",
    bgDeep: "#0D0610",
  },
  {
    id: "cyber_indigo",
    label: "Cyber Indigo",
    highlight: "#EEF2FF",
    lyrics: "#A5B4FC",
    surrounding: "#6D7CE0",
    bgPrimary: "#818CF8",
    bgSecondary: "#4F46E5",
    bgDeep: "#09081A",
  },
];

export const FONT_OPTIONS: { label: string; value: string }[] = [
  { label: "Plus Jakarta Sans", value: "Plus Jakarta Sans" },
  { label: "Inter", value: "Inter" },
  { label: "Outfit", value: "Outfit" },
  { label: "Sora", value: "Sora" },
  { label: "Space Grotesk", value: "Space Grotesk" },
  { label: "Playfair Display", value: "Playfair Display" },
  { label: "Manrope", value: "Manrope" },
  { label: "Poppins", value: "Poppins" },
  { label: "Montserrat", value: "Montserrat" },
  { label: "DM Sans", value: "DM Sans" },
  { label: "Raleway", value: "Raleway" },
  { label: "Syne", value: "Syne" },
  { label: "Unbounded", value: "Unbounded" },
  { label: "Oswald", value: "Oswald" },
  { label: "Bebas Neue", value: "Bebas Neue" },
  { label: "Anton", value: "Anton" },
  { label: "Cinzel", value: "Cinzel" },
  { label: "Instrument Serif", value: "Instrument Serif" },
  { label: "Caveat", value: "Caveat" },
  { label: "Great Vibes", value: "Great Vibes" },
  { label: "Segoe Variable", value: "Segoe UI Variable Display" },
];

/** Google Fonts css2 query for each selectable font. Loaded on demand (not at startup). */
export const FONT_GOOGLE_QUERY: Record<string, string> = {
  "Plus Jakarta Sans": "Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,600;1,700;1,800",
  Inter: "Inter:ital,wght@0,400;0,600;0,700;0,800;0,900;1,700;1,900",
  Outfit: "Outfit:wght@500;600;700;800;900",
  Sora: "Sora:wght@500;600;700;800",
  "Space Grotesk": "Space+Grotesk:wght@500;600;700",
  "Playfair Display": "Playfair+Display:ital,wght@0,600;0,700;0,800;0,900;1,600;1,700;1,800;1,900",
  Manrope: "Manrope:wght@400;500;600;700;800",
  Poppins: "Poppins:ital,wght@0,500;0,600;0,700;0,800;0,900;1,600;1,700;1,800",
  Montserrat: "Montserrat:ital,wght@0,500;0,600;0,700;0,800;0,900;1,600;1,700;1,800",
  "DM Sans": "DM+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,600;1,700",
  Raleway: "Raleway:ital,wght@0,500;0,600;0,700;0,800;0,900;1,600;1,700;1,800",
  Syne: "Syne:wght@600;700;800",
  Unbounded: "Unbounded:wght@400;500;600;700;800;900",
  Oswald: "Oswald:wght@500;600;700",
  "Bebas Neue": "Bebas+Neue",
  Anton: "Anton",
  Cinzel: "Cinzel:wght@600;700;800;900",
  "Instrument Serif": "Instrument+Serif:ital@0;1",
  Caveat: "Caveat:wght@500;700",
  "Great Vibes": "Great+Vibes",
};

export function fontCssUrl(family: string): string | null {
  const query = FONT_GOOGLE_QUERY[family];
  return query ? `https://fonts.googleapis.com/css2?family=${query}&display=swap` : null;
}

export const WEIGHT_OPTIONS: { label: string; value: number }[] = [
  { label: "SemiBold (600)", value: 600 },
  { label: "Bold (700)", value: 700 },
  { label: "ExtraBold (800)", value: 800 },
  { label: "Black (900)", value: 900 },
];

export const ANIMATION_STYLE_OPTIONS: { label: string; value: string }[] = [
  { label: "Random Mix (Auto Rotate)", value: "auto_mix" },
  { label: "Fisheye Visual (Icons)", value: "fisheye_visual" },
  { label: "Fisheye Clean", value: "fisheye" },
  { label: "Slant", value: "slant" },
  { label: "Elastic", value: "elastic" },
  { label: "Stomp", value: "stomp" },
  { label: "Recoil", value: "recoil" },
  { label: "Glide", value: "glide" },
  { label: "Ship", value: "ship" },
  { label: "Flex", value: "flex" },
  { label: "Mosaic (Staggered)", value: "mosaic" },
  { label: "Hinge (Swing Pivot)", value: "hinge" },
  { label: "Warp", value: "warp" },
  { label: "Constellation", value: "constellation" },
  { label: "Torque", value: "torque" },
  { label: "Clippings", value: "clippings" },
  { label: "Storyboard", value: "storyboard" },
  { label: "Echo", value: "echo" },
  { label: "Rush", value: "rush" },
  { label: "Silver Type", value: "silver_type" },
  { label: "Script", value: "script" },
  { label: "Scatter", value: "scatter" },
  { label: "Iris", value: "iris" },
  { label: "Prism", value: "prism" },
  { label: "Broadside", value: "broadside" },
  { label: "Highlighter", value: "highlighter" },
  { label: "Cutscene", value: "cutscene" },
  { label: "Reel", value: "reel" },
  { label: "Follow Focus", value: "follow_focus" },
  { label: "Typeset", value: "typeset" },
  { label: "Portal", value: "portal" },
];

export function findPreset(id: string): ColorPreset {
  return COLOR_PRESETS.find((p) => p.id === id) ?? COLOR_PRESETS[0];
}

function rgbToHslQuick(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const n = parseInt(clean.padEnd(6, "0").slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max - min < 1e-4) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

/**
 * Picks the closest curated cloudy theme out of the 15 presets to match
 * the playing song's extracted album art color (`palette.primary` & `palette.deep`).
 */
export function matchPresetToPalette(primaryHex: string, deepHex: string): ColorPreset {
  const [ah, as, al] = rgbToHslQuick(primaryHex);
  const [, , dl] = rgbToHslQuick(deepHex);
  const isDarkCover = dl < 0.085;

  // Monochrome / grayscale cover -> sleek Cyber Indigo or Midnight Rose
  if (as < 0.14) {
    return COLOR_PRESETS.find((p) => p.id === (al > 0.55 ? "cyber_indigo" : "violet")) ?? COLOR_PRESETS[0];
  }

  let best = COLOR_PRESETS[0];
  let bestDist = Infinity;

  for (const p of COLOR_PRESETS) {
    const [ph, , pl] = rgbToHslQuick(p.bgPrimary);
    const [, , pdl] = rgbToHslQuick(p.bgDeep);
    // Circular hue distance (dominant weight)
    const dhRaw = Math.abs(ah - ph);
    const dh = Math.min(dhRaw, 1 - dhRaw);
    const dlDist = Math.abs(al - pl) * 0.16;
    // Gently prefer the moody dark-anchored themes (Obsidian Lime / Midnight Rose / Cyber Indigo) for dark covers
    const darkBonus = isDarkCover && pdl < 0.065 ? -0.025 : 0;
    const score = dh + dlDist + darkBonus;
    if (score < bestDist) {
      bestDist = score;
      best = p;
    }
  }
  return best;
}

function makeDemoLine(startMs: number, endMs: number, words: string[]) {
  const step = (endMs - startMs) / words.length;
  return {
    startMs,
    endMs,
    text: words.join(" "),
    words: words.map((text, i) => ({
      text,
      startMs: Math.round(startMs + i * step),
      endMs: Math.round(startMs + (i + 1) * step),
    })),
  };
}

export const DEMO_LYRICS: SyncedLyrics = {
  source: "demo",
  isWordSynced: true,
  instrumental: false,
  lines: [
    makeDemoLine(0, 2900, ["Baby", "I'll", "be", "your", "fan"]),
    makeDemoLine(2900, 6000, ["Hold", "me", "close", "like", "you", "mean", "it"]),
    makeDemoLine(6000, 9100, ["Be", "my", "future", "and", "my", "past"]),
    makeDemoLine(9100, 12100, ["Love", "me", "like", "I'm", "the", "last"]),
    makeDemoLine(12100, 14800, ["Dance", "under", "golden", "stars"]),
    makeDemoLine(14800, 17900, ["Rain", "falling", "over", "the", "city"]),
    makeDemoLine(17900, 21000, ["Butterflies", "can", "fly", "tonight"]),
    makeDemoLine(21000, 24000, ["Moonlight", "drifting", "across", "the", "sky"]),
  ],
};

export const DEMO_DURATION_MS = 24000;

/** Creates a sleek procedural album cover data URL for Preview Demo mode. */
export function createDemoAlbumArtDataUrl(): string {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return "";

  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, "#1c2238");
  g.addColorStop(0.52, "#464d63");
  g.addColorStop(1, "#a29ea8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const r1 = ctx.createRadialGradient(140, 130, 10, 140, 130, 320);
  r1.addColorStop(0, "rgba(255, 224, 175, 0.72)");
  r1.addColorStop(1, "rgba(255, 224, 175, 0)");
  ctx.fillStyle = r1;
  ctx.fillRect(0, 0, 512, 512);

  const r2 = ctx.createRadialGradient(400, 390, 20, 400, 390, 310);
  r2.addColorStop(0, "rgba(130, 110, 220, 0.65)");
  r2.addColorStop(1, "rgba(130, 110, 220, 0)");
  ctx.fillStyle = r2;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.textAlign = "center";
  ctx.font = "800 58px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillText("MIDNIGHT", 256, 240);
  ctx.font = "500 22px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText("FISHEYE DEMO • 2026", 256, 286);

  return c.toDataURL("image/jpeg", 0.9);
}
