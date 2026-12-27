export type VisualMode = "better_lyrics" | "fisheye_visual" | "fisheye";
export type AnimationStyle =
  | "auto_mix"
  | "fisheye_visual"
  | "fisheye"
  | "slant"
  | "elastic"
  | "stomp"
  | "recoil"
  | "glide"
  | "ship"
  | "flex"
  | "mosaic"
  | "hinge"
  | "warp"
  | "constellation"
  | "torque"
  | "clippings"
  | "storyboard"
  | "echo"
  | "rush"
  | "silver_type"
  | "script"
  | "scatter"
  | "iris"
  | "prism"
  | "broadside"
  | "highlighter"
  | "cutscene"
  | "reel"
  | "follow_focus"
  | "typeset"
  | "portal";
export type LayoutMode = "split" | "centered";
export type GlowMode = "soft_haze" | "clear_flow" | "edge_light";
export type ItalicMode = "alternating" | "italic" | "upright";

export interface MonitorInfo {
  index: number;
  label: string;
  deviceName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface AppConfig {
  enabled: boolean;
  mode: VisualMode;
  animationStyle: AnimationStyle;
  layout: LayoutMode;
  targetMonitor: number | null;
  showAlbumCard: boolean;
  useAlbumArtBg: boolean;
  bgBlurStrength: number;
  warpIntensity: number;
  animationSpeed: number;
  colorPreset: string;
  colorHighlight: string;
  colorLyrics: string;
  colorSurrounding: string;
  glowMode: GlowMode;
  useAlbumColors: boolean;
  fontFamily: string;
  fontWeight: number;
  italicMode: ItalicMode;
  distortionStrength: number;
  distortionRadius: number;
  textScale: number;
  textWidth: number;
  supportingScale: number;
  transitionSpeed: number;
  blurIntensity: number;
  syncOffsetMs: number;
  bgBrightness: number;
  glowIntensity: number;
  grainStrength: number;
  particleIntensity: number;
  targetFps: number;
  pauseFadeDelaySecs: number;
  attachToDesktop: boolean;
  showTrackBadge: boolean;
  showDoodleIcons: boolean;
}

export interface AlbumPalette {
  primary: string;
  secondary: string;
  deep: string;
  highlight: string;
  accent1?: string;
  accent2?: string;
  accent3?: string;
}

export interface MediaSnapshot {
  hasSession: boolean;
  isPlaying: boolean;
  title: string;
  artist: string;
  album: string;
  positionMs: number;
  durationMs: number;
  updatedAtEpochMs: number;
  sourceApp: string;
  palette: AlbumPalette | null;
}

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  startMs: number;
  endMs: number;
  text: string;
  words: LyricWord[];
}

export interface SyncedLyrics {
  source: string;
  isWordSynced: boolean;
  instrumental: boolean;
  lines: LyricLine[];
}

export interface ColorPreset {
  id: string;
  label: string;
  highlight: string;
  lyrics: string;
  surrounding: string;
  bgPrimary: string;
  bgSecondary: string;
  bgDeep: string;
}
