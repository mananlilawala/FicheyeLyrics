import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  createDemoAlbumArtDataUrl,
  DEMO_DURATION_MS,
  DEMO_LYRICS,
  findPreset,
  fontCssUrl,
} from "../presets";
import { SyncEngine } from "../syncEngine";
import type {
  AlbumPalette,
  AnimationStyle,
  AppConfig,
  GlowMode,
  ItalicMode,
  MediaSnapshot,
  SyncedLyrics,
  VisualMode,
} from "../types";
import { BetterLyricsView } from "./betterLyricsView";
import { FisheyeEngine } from "./fisheye/engine";
import { GLPipeline, hexToRgbNorm } from "./glPipeline";

const glCanvas = document.getElementById("gl-canvas") as HTMLCanvasElement;
const stage = document.getElementById("stage") as HTMLDivElement;
const albumCard = document.getElementById("album-card") as HTMLDivElement;
const albumArtImg = document.getElementById("album-art-img") as HTMLImageElement;
const albumArtVideo = document.getElementById("album-art-video") as HTMLVideoElement | null;
const albumArtPlaceholder = document.getElementById("album-art-placeholder") as HTMLDivElement;
const cardTitle = document.getElementById("card-title") as HTMLDivElement;
const cardSub = document.getElementById("card-sub") as HTMLDivElement;
const progressFill = document.getElementById("progress-fill") as HTMLDivElement;
const progressThumb = document.getElementById("progress-thumb") as HTMLDivElement;
const timeCur = document.getElementById("time-cur") as HTMLDivElement;
const timeDur = document.getElementById("time-dur") as HTMLDivElement;

const blContainer = document.getElementById("better-lyrics") as HTMLDivElement;
const blScroll = document.getElementById("bl-scroll") as HTMLDivElement;

const trackBadge = document.getElementById("track-badge") as HTMLDivElement;
const trackTitleEl = document.getElementById("track-title") as HTMLDivElement;
const trackArtistEl = document.getElementById("track-artist") as HTMLDivElement;

const glPipeline = new GLPipeline(glCanvas);
const fisheyeEngine = new FisheyeEngine(glPipeline.maxTextureSize);
const betterLyricsView = new BetterLyricsView(blContainer, blScroll);
const syncEngine = new SyncEngine();

const cardControls = document.getElementById("card-controls") as HTMLDivElement | null;
const scIcoPlay = document.getElementById("sc-ico-play") as unknown as SVGElement | null;
const scIcoPause = document.getElementById("sc-ico-pause") as unknown as SVGElement | null;
let isFullscreen = false;

let config: AppConfig = {
  enabled: true,
  mode: "fisheye_visual",
  animationStyle: "fisheye_visual",
  layout: "split",
  targetMonitor: 0,
  showAlbumCard: true,
  useAlbumArtBg: true,
  bgBlurStrength: 0.78,
  warpIntensity: 0.42,
  animationSpeed: 1.0,
  colorPreset: "gold",
  colorHighlight: "#F5EFC4",
  colorLyrics: "#D8B442",
  colorSurrounding: "#BC9834",
  glowMode: "clear_flow",
  useAlbumColors: true,
  fontFamily: "Instrument Serif",
  fontWeight: 700,
  italicMode: "upright",
  distortionStrength: 0.62,
  distortionRadius: 0.72,
  textScale: 1.0,
  textWidth: 0.88,
  supportingScale: 1.0,
  transitionSpeed: 1.15,
  blurIntensity: 0.0,
  syncOffsetMs: 0,
  bgBrightness: 1.0,
  glowIntensity: 0.92,
  grainStrength: 0.04,
  particleIntensity: 0.16,
  targetFps: 60,
  pauseFadeDelaySecs: 4,
  attachToDesktop: true,
  showTrackBadge: false,
  showDoodleIcons: true,
};

let lyrics: SyncedLyrics = {
  source: "none",
  isWordSynced: false,
  instrumental: false,
  lines: [],
};

let palette: AlbumPalette | null = null;
let currentTitle = "";
let currentArtist = "";
let currentAlbum = "";
let currentDurationMs = 0;
let realAlbumArtUrl: string | null = null;
let realAnimatedArtUrl: string | null = null;
let activeAnimatedArtUrl: string | null = null;
// Built lazily only when preview mode actually needs the demo cover.
let demoAlbumArtUrlCache: string | null = null;
function demoAlbumArtUrl(): string {
  if (demoAlbumArtUrlCache === null) demoAlbumArtUrlCache = createDemoAlbumArtDataUrl();
  return demoAlbumArtUrlCache;
}

// Loads only the active lyric font on demand instead of every font at startup.
const loadedFontFamilies = new Set<string>();
function ensureFontLoaded(family: string, weight: number): void {
  if (loadedFontFamilies.has(family)) return;
  const url = fontCssUrl(family);
  if (!url) {
    loadedFontFamilies.add(family);
    return;
  }
  loadedFontFamilies.add(family);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  link.dataset.lyricFont = family;
  link.onload = () => {
    if (!("fonts" in document)) return;
    // Wait for the exact face, then force one crisp redraw with the real font.
    document.fonts
      .load(`${weight} 48px "${family}"`)
      .catch(() => {})
      .then(() => {
        fisheyeEngine.resize(window.innerWidth, window.innerHeight);
        betterLyricsView.refreshFonts();
        if (visible || previewActive) ensureLoopRunning();
      });
  };
  link.onerror = () => {
    // Allow a later retry if the network was unavailable at startup.
    loadedFontFamilies.delete(family);
  };
  document.head.appendChild(link);
}
let activeArtUrl: string | null = null;

let visible = false;
let previewActive = false;
let previewStartMs = performance.now();
let frozenPosMs: number | null = null;

let curPrimary: [number, number, number] = hexToRgbNorm("#EBC852");
let curSecondary: [number, number, number] = hexToRgbNorm("#A81620");
let curDeep: [number, number, number] = hexToRgbNorm("#250826");

let rafId: number | null = null;
let lastFramePerf = performance.now();
let lastRenderPerf = 0;
let fluidTimeSec = 0;
let currentFluidSpeed = 1.0;
let hideSuspendTimer: number | null = null;
let isCurrentlyTransitioning = false;

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function applyAlbumArt(url: string | null): void {
  if (url === activeArtUrl) return;
  activeArtUrl = url;
  if (!url) {
    albumArtImg.classList.remove("loaded");
    albumArtImg.removeAttribute("src");
    albumArtPlaceholder.style.display = "flex";
    glPipeline.setAlbumArt(null);
    return;
  }

  const loader = new Image();
  loader.onload = () => {
    loader.onload = null;
    if (activeArtUrl !== url) return;
    albumArtImg.src = url;
    albumArtImg.classList.add("loaded");
    albumArtPlaceholder.style.display = "none";
    glPipeline.setAlbumArt(loader, config.bgBlurStrength);
  };
  loader.onerror = () => {
    loader.onload = null;
    loader.onerror = null;
  };
  loader.src = url;
}

function applyAnimatedArt(url: string | null): void {
  if (!albumArtVideo) return;
  if (url === activeAnimatedArtUrl) return;
  activeAnimatedArtUrl = url;

  if (!url) {
    albumArtVideo.classList.remove("loaded");
    albumArtVideo.pause();
    albumArtVideo.removeAttribute("src");
    albumArtVideo.load();
    return;
  }

  albumArtVideo.classList.remove("loaded");
  albumArtVideo.src = url;
  albumArtVideo.load();
  albumArtVideo.oncanplay = () => {
    if (activeAnimatedArtUrl !== url) return;
    albumArtVideo.classList.add("loaded");
    if (previewActive || syncEngine.getIsPlaying()) {
      void albumArtVideo.play().catch(() => {});
    }
  };
  albumArtVideo.onerror = () => {
    if (activeAnimatedArtUrl !== url) return;
    albumArtVideo.classList.remove("loaded");
  };
  // Try to play immediately; if blocked, retry on canplay
  void albumArtVideo.play().catch(() => {});
}

function applyLayoutClasses(): void {
  const showCard = config.layout === "split" && config.showAlbumCard;
  stage.classList.toggle("split", showCard);
  stage.classList.toggle("centered", !showCard);
  albumCard.classList.toggle("hidden", !showCard);

  // The card control strip is only clickable when the wallpaper window accepts mouse input:
  // in Fullscreen mode, or in the plain browser preview. In Desktop WorkerW mode the window is
  // click-through, so hide the strip and let the user use the top-edge hover pill instead.
  if (cardControls) {
    const canClick = !isTauriEnv() || isFullscreen;
    cardControls.style.display = canClick ? "inline-flex" : "none";
  }

  const isBetterLyrics = config.mode === "better_lyrics";
  betterLyricsView.setActive(isBetterLyrics);

  trackBadge.classList.toggle(
    "visible",
    visible && !showCard && config.showTrackBadge && (previewActive || !!currentTitle)
  );
}

function ensureLoopRunning(): void {
  if (rafId !== null) return;
  lastFramePerf = performance.now();
  rafId = requestAnimationFrame(frame);
}

function scheduleSuspend(): void {
  if (hideSuspendTimer !== null) window.clearTimeout(hideSuspendTimer);
  // Wait for CSS opacity fade (750ms) to finish before halting the RAF loop
  hideSuspendTimer = window.setTimeout(() => {
    hideSuspendTimer = null;
    if (!visible && !previewActive && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }, 850);
}

function setVisibleState(next: boolean): void {
  visible = next;
  glCanvas.classList.toggle("visible", next);
  stage.classList.toggle("visible", next);
  applyLayoutClasses();
  if (next) {
    if (hideSuspendTimer !== null) {
      window.clearTimeout(hideSuspendTimer);
      hideSuspendTimer = null;
    }
    ensureLoopRunning();
  } else {
    scheduleSuspend();
  }
}

function updateTrackMeta(): void {
  if (previewActive) {
    cardTitle.textContent = "Midnight Horizon";
    cardSub.textContent = "Fisheye Demo • Preview";
    trackTitleEl.textContent = "Midnight Horizon";
    trackArtistEl.textContent = "Preview Mode";
    applyAlbumArt(demoAlbumArtUrl());
    applyAnimatedArt(null);
  } else {
    cardTitle.textContent = currentTitle || "Play music to begin";
    const subParts = [currentArtist, currentAlbum].filter((p) => p && p.trim().length > 0);
    cardSub.textContent = subParts.length ? subParts.join(" • ") : "Synced lyrics wallpaper";
    trackTitleEl.textContent = currentTitle;
    trackArtistEl.textContent = currentArtist;
    applyAlbumArt(realAlbumArtUrl);
    applyAnimatedArt(realAnimatedArtUrl);
  }
  applyLayoutClasses();
}

function handleResize(): void {
  glPipeline.resize(window.innerWidth, window.innerHeight);
  fisheyeEngine.resize(window.innerWidth, window.innerHeight);
  betterLyricsView.invalidateScroll();
}

window.addEventListener("resize", handleResize);
handleResize();

function applyDemoUrlOverrides(): void {
  const params = new URLSearchParams(window.location.search);
  const presetId = params.get("preset");
  if (presetId) {
    const p = findPreset(presetId);
    config.colorPreset = p.id;
    config.colorHighlight = p.highlight;
    config.colorLyrics = p.lyrics;
    config.colorSurrounding = p.surrounding;
    config.useAlbumColors = false;
    config.useAlbumArtBg = false;
    curPrimary = hexToRgbNorm(p.bgPrimary);
    curSecondary = hexToRgbNorm(p.bgSecondary);
    curDeep = hexToRgbNorm(p.bgDeep);
  }
  const mode = params.get("mode") as VisualMode | null;
  if (mode === "fisheye_visual" || mode === "fisheye" || mode === "better_lyrics") {
    config.mode = mode;
  }
  const style = params.get("style") as AnimationStyle | null;
  if (style) config.animationStyle = style;
  const artBg = params.get("artbg");
  if (artBg === "1" || artBg === "true") {
    config.useAlbumColors = true;
    config.useAlbumArtBg = true;
  }
  const warp = params.get("warp");
  if (warp !== null) config.warpIntensity = parseFloat(warp);
  const glow = params.get("glow") as GlowMode | null;
  if (glow === "soft_haze" || glow === "clear_flow" || glow === "edge_light") {
    config.glowMode = glow;
  }
  const font = params.get("font");
  if (font) config.fontFamily = font;
  const italic = params.get("italic") as ItalicMode | null;
  if (italic === "alternating" || italic === "italic" || italic === "upright") {
    config.italicMode = italic;
  }
  const dist = params.get("distortion");
  if (dist !== null) config.distortionStrength = parseFloat(dist);
  const rad = params.get("radius");
  if (rad !== null) config.distortionRadius = parseFloat(rad);
  const pos = params.get("pos");
  if (pos !== null) frozenPosMs = parseFloat(pos);
  const weight = params.get("weight");
  if (weight !== null) config.fontWeight = parseInt(weight, 10);
  const grain = params.get("grain");
  if (grain !== null) config.grainStrength = parseFloat(grain);
  const blur = params.get("blur");
  if (blur !== null) config.blurIntensity = parseFloat(blur);
  const split = params.get("layout");
  if (split === "split") {
    config.layout = "split";
    config.showAlbumCard = true;
  }
}

async function init(): Promise<void> {
  if (!isTauriEnv()) {
    // Standalone Vite preview fallback so the exact real renderer can be inspected in any browser
    previewActive = true;
    applyDemoUrlOverrides();
    if ("fonts" in document) {
      await document.fonts.ready;
    }
    const preset = findPreset(config.colorPreset);
    curPrimary = hexToRgbNorm(preset.bgPrimary);
    curSecondary = hexToRgbNorm(preset.bgSecondary);
    curDeep = hexToRgbNorm(preset.bgDeep);
    ensureFontLoaded(config.fontFamily, config.fontWeight);
    setVisibleState(true);
    updateTrackMeta();
    return;
  }

  // Wire on-screen mini playback controls under album card
  const bindControl = (id: string, run: () => void) => {
    document.getElementById(id)?.addEventListener("click", () => {
      void Promise.resolve(run()).catch((err) => console.warn(`control ${id} failed:`, err));
    });
  };
  bindControl("sc-prev", () => invoke("media_control", { action: "prev" }));
  bindControl("sc-play", () => invoke("media_control", { action: "play_pause" }));
  bindControl("sc-next", () => invoke("media_control", { action: "next" }));
  bindControl("sc-full", () => invoke("toggle_fullscreen"));
  bindControl("sc-settings", () => invoke("open_settings_window"));

  try {
    config = { ...config, ...(await invoke<Partial<AppConfig>>("get_config")) };
    ensureFontLoaded(config.fontFamily, config.fontWeight);
    // Fetch all initial state in parallel so the first frame appears immediately —
    // including `get_wallpaper_visible` so opening while music is already playing shows right away!
    const [media, loadedLyrics, loadedPalette, artUrl, animUrl, initialVisible] = await Promise.all([
      invoke<MediaSnapshot>("get_current_media"),
      invoke<SyncedLyrics>("get_current_lyrics"),
      invoke<AlbumPalette>("get_current_palette"),
      invoke<string | null>("get_current_album_art"),
      invoke<string | null>("get_current_animated_art"),
      invoke<boolean>("get_wallpaper_visible"),
    ]);
    lyrics = loadedLyrics;
    palette = loadedPalette;
    realAlbumArtUrl = artUrl;
    realAnimatedArtUrl = animUrl;
    if (media.hasSession) {
      currentTitle = media.title;
      currentArtist = media.artist;
      currentAlbum = media.album;
      currentDurationMs = media.durationMs;
      syncEngine.updateFromSnapshot(media);
    }
    updateTrackMeta();
    if (initialVisible || (config.enabled && media.hasSession && media.isPlaying)) {
      setVisibleState(true);
    }
  } catch (err) {
    console.warn("Initial invoke failed:", err);
  }

  await listen<AppConfig>("config-updated", (e) => {
    config = { ...config, ...e.payload };
    ensureFontLoaded(config.fontFamily, config.fontWeight);
    applyLayoutClasses();
    if (!config.enabled && !previewActive) {
      setVisibleState(false);
    } else if (config.enabled && syncEngine.getIsPlaying() && !visible) {
      setVisibleState(true);
    } else if (visible || previewActive) {
      ensureLoopRunning();
    }
  });

  await listen<MediaSnapshot>("media-tick", (e) => {
    const snap = e.payload;
    if (snap.hasSession && snap.title.trim().length > 0) {
      currentTitle = snap.title;
      currentArtist = snap.artist;
      currentAlbum = snap.album;
      currentDurationMs = snap.durationMs;
      syncEngine.updateFromSnapshot(snap);
    } else if (!snap.hasSession && !visible) {
      currentTitle = "";
      currentArtist = "";
      currentAlbum = "";
      currentDurationMs = 0;
      syncEngine.updateFromSnapshot(snap);
    } else if (!snap.hasSession && visible) {
      // Hold last metadata cleanly during transient skip glitches instead of flashing empty state
      syncEngine.updateFromSnapshot({ ...snap, isPlaying: false });
    }
    if (snap.palette) {
      palette = snap.palette;
    }
    if (!previewActive) {
      updateTrackMeta();
      if (config.enabled && snap.hasSession && snap.isPlaying && !visible) {
        setVisibleState(true);
      }
    }
  });

  await listen<MediaSnapshot>("track-changed", (e) => {
    currentTitle = e.payload.title;
    currentArtist = e.payload.artist;
    currentAlbum = e.payload.album;
    currentDurationMs = e.payload.durationMs;
    lyrics = { source: "loading", isWordSynced: false, instrumental: false, lines: [] };
    if (!previewActive) {
      updateTrackMeta();
    }
  });

  await listen<string | null>("album-art-updated", (e) => {
    realAlbumArtUrl = e.payload;
    if (!previewActive) {
      applyAlbumArt(realAlbumArtUrl);
    }
  });

  await listen<string | null>("animated-art-updated", (e) => {
    realAnimatedArtUrl = e.payload;
    if (!previewActive) {
      applyAnimatedArt(realAnimatedArtUrl);
    }
  });

  await listen<SyncedLyrics>("lyrics-loaded", (e) => {
    lyrics = e.payload;
    if (visible || previewActive) ensureLoopRunning();
  });

  await listen<AlbumPalette>("palette-updated", (e) => {
    palette = e.payload;
  });

  await listen<boolean>("visibility-change", (e) => {
    if (!previewActive) {
      setVisibleState(e.payload);
    }
  });

  await listen<boolean>("preview-mode", (e) => {
    previewActive = e.payload;
    if (previewActive) {
      previewStartMs = performance.now();
      setVisibleState(true);
    } else {
      setVisibleState(config.enabled && syncEngine.getIsPlaying());
    }
    updateTrackMeta();
  });

  await listen("toggle-preview", async () => {
    previewActive = !previewActive;
    await invoke("set_preview_active", { active: previewActive });
  });

  await listen("reload-lyrics-request", async () => {
    await invoke("reload_lyrics");
  });

  await listen<boolean>("fullscreen-changed", (e) => {
    isFullscreen = e.payload;
    applyLayoutClasses();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFullscreen) {
      void invoke("toggle_fullscreen");
    }
  });

  try {
    isFullscreen = await invoke<boolean>("get_fullscreen");
    applyLayoutClasses();
  } catch {
    // ignore if unavailable
  }

  ensureLoopRunning();
}


function frame(nowPerf: number): void {
  if (!visible && !previewActive && hideSuspendTimer === null) {
    rafId = null;
    return;
  }

  // Do no GPU work while the window is minimized or fully hidden behind other windows.
  if (document.hidden) {
    rafId = requestAnimationFrame(frame);
    return;
  }

  // Run at the configured target FPS all the time - smooth 60 FPS animation always
  const userCap = config.targetFps <= 30 ? 33.0 : 15.0;
  const targetIntervalMs = isCurrentlyTransitioning ? userCap : Math.max(userCap, 15.0);
  if (nowPerf - lastRenderPerf < targetIntervalMs) {
    rafId = requestAnimationFrame(frame);
    return;
  }

  const dtSec = Math.max(0.001, Math.min(0.1, (nowPerf - lastFramePerf) * 0.001));
  lastFramePerf = nowPerf;
  lastRenderPerf = nowPerf;

  const timeSec = nowPerf * 0.001;
  // Exact album-art fluid background (Better Lyrics Shaders / Kawarp faithful):
  // Uses the pre-tinted, Kawase-blurred 128×128 half-float album cover field
  // (`useAlbumArtBg: true`) and true unshifted RGB lyric colors.
  const useExactArt = config.useAlbumColors && (previewActive || palette !== null);
  const preset = findPreset(config.colorPreset);

  const targetPrimary = hexToRgbNorm(useExactArt && palette ? palette.primary : preset.bgPrimary);
  const targetSecondary = hexToRgbNorm(useExactArt && palette ? palette.secondary : preset.bgSecondary);
  const targetDeep = hexToRgbNorm(useExactArt && palette ? palette.deep : preset.bgDeep);

  // Smooth ~1.5s color crossfade gliding gracefully with the background texture transition
  const colLerp = 1 - Math.exp(-dtSec * 1.15);
  curPrimary = lerp3(curPrimary, targetPrimary, colLerp);
  curSecondary = lerp3(curSecondary, targetSecondary, colLerp);
  curDeep = lerp3(curDeep, targetDeep, colLerp);

  const renderCfg: AppConfig = useExactArt
    ? {
        ...config,
        colorHighlight: palette?.highlight || config.colorHighlight,
        colorLyrics: palette?.accent1 || palette?.primary || config.colorLyrics,
        colorSurrounding: palette?.accent2 || palette?.secondary || config.colorSurrounding,
        useAlbumArtBg: true,
      }
    : { ...config, useAlbumArtBg: false };

  // Sync play/pause icon on on-screen card controls + pause animated cover video & image motion
  const isPlayingNow = previewActive || syncEngine.getIsPlaying();
  albumArtImg.classList.toggle("is-playing", isPlayingNow);
  if (scIcoPlay && scIcoPause) {
    scIcoPlay.style.display = isPlayingNow ? "none" : "block";
    scIcoPause.style.display = isPlayingNow ? "block" : "none";
  }
  if (albumArtVideo && activeAnimatedArtUrl) {
    if (isPlayingNow && albumArtVideo.paused) {
      void albumArtVideo.play().catch(() => {});
    } else if (!isPlayingNow && !albumArtVideo.paused) {
      albumArtVideo.pause();
    }
  }

  // Smooth accumulated fluid time (like @kawarp/core) — speed changes glide without jumping
  const organicPulse = isPlayingNow ? 1.0 + 0.14 * Math.sin(timeSec * 0.85) : 0.15;
  const targetFluidSpeed = Math.max(0.02, renderCfg.animationSpeed * organicPulse);
  currentFluidSpeed += (targetFluidSpeed - currentFluidSpeed) * (1 - Math.exp(-dtSec * 2.8));
  fluidTimeSec += dtSec * currentFluidSpeed;

  const activeLyrics = previewActive ? DEMO_LYRICS : lyrics;
  const positionMs =
    frozenPosMs !== null
      ? frozenPosMs
      : previewActive
      ? (nowPerf - previewStartMs) % DEMO_DURATION_MS
      : syncEngine.getPositionMs(config.syncOffsetMs);
  const durationMs = previewActive ? DEMO_DURATION_MS : currentDurationMs;

  // Update album card live progress bar smoothly only when card is visible
  if (config.layout === "split" && config.showAlbumCard) {
    const pct = durationMs > 0 ? Math.max(0, Math.min(100, (positionMs / durationMs) * 100)) : 0;
    progressFill.style.width = `${pct.toFixed(2)}%`;
    progressThumb.style.left = `${pct.toFixed(2)}%`;
    timeCur.textContent = formatTime(positionMs);
    timeDur.textContent = formatTime(durationMs);
  }

  const isBetterLyrics = renderCfg.mode === "better_lyrics";
  const bgParams = {
    timeSec: fluidTimeSec,
    wallTimeSec: timeSec,
    bgPrimary: curPrimary,
    bgSecondary: curSecondary,
    bgDeep: curDeep,
    brightness: renderCfg.bgBrightness,
    glowIntensity: renderCfg.glowIntensity,
    grainStrength: renderCfg.grainStrength,
    particleIntensity: renderCfg.particleIntensity,
    glowMode: renderCfg.glowMode,
    useAlbumArtBg: renderCfg.useAlbumArtBg,
    bgBlurStrength: renderCfg.bgBlurStrength,
    warpIntensity: renderCfg.warpIntensity,
    animationSpeed: renderCfg.animationSpeed,
    isFisheye: !isBetterLyrics,
    saturation: 1.06,
    scale: 1.0,
    dithering: 0.008,
    tintColor: [0.09, 0.09, 0.10] as [number, number, number],
    tintIntensity: 0.04,
  };

  if (isBetterLyrics) {
    glPipeline.releaseLyricsTexture();
    betterLyricsView.update(
      activeLyrics,
      positionMs,
      renderCfg,
      previewActive ? "Midnight Horizon" : currentTitle
    );
    glPipeline.render(bgParams, null);
    isCurrentlyTransitioning = false;
  } else {
    const res = fisheyeEngine.update(
      activeLyrics,
      positionMs,
      renderCfg,
      previewActive ? "Midnight Horizon" : currentTitle,
      previewActive ? "Fisheye Demo" : currentArtist,
      timeSec,
      dtSec
    );
    if (res.needsUpload) {
      glPipeline.uploadLyricsCanvas(fisheyeEngine.typography.canvas);
    }
    isCurrentlyTransitioning = res.isTransitioning;
    glPipeline.render(bgParams, res.params);
  }

  rafId = requestAnimationFrame(frame);
}

init();
