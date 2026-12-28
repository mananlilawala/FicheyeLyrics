import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ANIMATION_STYLE_OPTIONS,
  COLOR_PRESETS,
  FONT_OPTIONS,
  WEIGHT_OPTIONS,
} from "../presets";
import type {
  AnimationStyle,
  AppConfig,
  GlowMode,
  ItalicMode,
  LayoutMode,
  MediaSnapshot,
  MonitorInfo,
  SyncedLyrics,
  VisualMode,
} from "../types";

const root = document.getElementById("app") as HTMLDivElement;

type TabId = "stage" | "shader" | "type" | "system";
let activeTab: TabId = "stage";

let config: AppConfig | null = null;
let monitors: MonitorInfo[] = [];
let previewActive = false;
let currentArtUrl: string | null = null;
let media: MediaSnapshot = {
  hasSession: false,
  isPlaying: false,
  title: "",
  artist: "",
  album: "",
  positionMs: 0,
  durationMs: 0,
  updatedAtEpochMs: 0,
  sourceApp: "",
  palette: null,
};
let lyricStatus = "Waiting for music...";

let saveTimer: number | null = null;
function saveConfig(immediate = false): void {
  if (!config) return;
  const snapshot = { ...config };
  if (immediate) {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    void invoke("update_config", { config: snapshot });
    return;
  }
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    if (config) void invoke("update_config", { config });
  }, 45);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderTabBody(c: AppConfig): string {
  if (activeTab === "stage") {
    return `
      <div class="group">
        <div class="group-label">Visual Mode</div>
        <div class="seg" id="mode-seg">
          <button data-mode="fisheye_visual" class="${c.mode === "fisheye_visual" ? "active" : ""}">Kinetic Stage</button>
          <button data-mode="fisheye" class="${c.mode === "fisheye" ? "active" : ""}">Clean Stage</button>
          <button data-mode="better_lyrics" class="${c.mode === "better_lyrics" ? "active" : ""}">BetterLyrics</button>
        </div>
        <div class="row">
          <span class="row-label">Animation Style</span>
          <select id="sel-anim-style">
            ${ANIMATION_STYLE_OPTIONS.map(
              (o) => `<option value="${o.value}" ${c.animationStyle === o.value ? "selected" : ""}>${o.label}</option>`
            ).join("")}
          </select>
        </div>
      </div>

      <div class="group">
        <div class="group-label">Layout &amp; Card</div>
        <div class="seg" id="layout-seg">
          <button data-layout="centered" class="${c.layout === "centered" ? "active" : ""}">Centered Full</button>
          <button data-layout="split" class="${c.layout === "split" ? "active" : ""}">Album Card + Lyrics</button>
        </div>
        <label class="switch">
          <span>Show album art card &amp; progress bar</span>
          <input type="checkbox" id="chk-album-card" ${c.showAlbumCard ? "checked" : ""} />
        </label>
        <label class="switch">
          <span>Show inline keyword icons</span>
          <input type="checkbox" id="chk-doodles" ${c.showDoodleIcons ? "checked" : ""} />
        </label>
      </div>

      <div class="group">
        <div class="group-label">Timing &amp; Idle</div>
        <div class="slider-row">
          <div class="slider-head"><span>Lyric Sync Offset</span><span id="val-offset">${c.syncOffsetMs >= 0 ? "+" : ""}${c.syncOffsetMs}ms</span></div>
          <input type="range" id="rng-offset" min="-1000" max="1000" step="10" value="${c.syncOffsetMs}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Pause Fade Delay</span><span id="val-delay">${c.pauseFadeDelaySecs}s</span></div>
          <input type="range" id="rng-delay" min="0" max="20" step="1" value="${c.pauseFadeDelaySecs}" />
        </div>
      </div>
    `;
  }

  if (activeTab === "shader") {
    return `
      <div class="group">
        <div class="group-label">Album Art &amp; Theme Colors</div>
        <label class="switch" style="margin-bottom: 10px;">
          <span>Match colors &amp; background to album art</span>
          <input type="checkbox" id="chk-album-colors" ${c.useAlbumColors ? "checked" : ""} />
        </label>
        <div class="swatches" id="swatches">
          ${COLOR_PRESETS.map(
            (p) => `
            <button
              class="swatch ${!c.useAlbumColors && c.colorPreset === p.id ? "active" : ""}"
              data-preset="${p.id}"
              title="${p.label}"
              style="background: linear-gradient(135deg, ${p.bgPrimary}, ${p.bgSecondary}, ${p.bgDeep});"
            ></button>`
          ).join("")}
        </div>
        <div class="color-pickers">
          <label class="picker-box">
            Highlight
            <input type="color" id="col-highlight" value="${c.colorHighlight}" />
          </label>
          <label class="picker-box">
            Lyrics
            <input type="color" id="col-lyrics" value="${c.colorLyrics}" />
          </label>
          <label class="picker-box">
            Surrounding
            <input type="color" id="col-surrounding" value="${c.colorSurrounding}" />
          </label>
        </div>
      </div>

      <div class="group">
        <div class="group-label">Background Shader</div>
        <div class="seg" id="glow-seg">
          <button data-glow="soft_haze" class="${c.glowMode === "soft_haze" ? "active" : ""}">Soft Haze</button>
          <button data-glow="clear_flow" class="${c.glowMode === "clear_flow" ? "active" : ""}">Clear Flow</button>
          <button data-glow="edge_light" class="${c.glowMode === "edge_light" ? "active" : ""}">Edge Light</button>
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Fluid Flow Warp</span><span id="val-warp">${Math.round(c.warpIntensity * 100)}%</span></div>
          <input type="range" id="rng-warp" min="0" max="1" step="0.02" value="${c.warpIntensity}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Motion Speed</span><span id="val-aspeed">${c.animationSpeed.toFixed(2)}×</span></div>
          <input type="range" id="rng-aspeed" min="0.2" max="2.5" step="0.05" value="${c.animationSpeed}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Background Softness</span><span id="val-blur">${Math.round(c.bgBlurStrength * 100)}%</span></div>
          <input type="range" id="rng-blur" min="0.1" max="1" step="0.02" value="${c.bgBlurStrength}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Brightness</span><span id="val-brightness">${Math.round(c.bgBrightness * 100)}%</span></div>
          <input type="range" id="rng-brightness" min="0.3" max="1.4" step="0.02" value="${c.bgBrightness}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Glow Intensity</span><span id="val-glow">${Math.round(c.glowIntensity * 100)}%</span></div>
          <input type="range" id="rng-glow" min="0" max="1.5" step="0.05" value="${c.glowIntensity}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Film Grain</span><span id="val-grain">${Math.round(c.grainStrength * 100)}%</span></div>
          <input type="range" id="rng-grain" min="0" max="0.22" step="0.005" value="${c.grainStrength}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Particles</span><span id="val-particles">${Math.round(c.particleIntensity * 100)}%</span></div>
          <input type="range" id="rng-particles" min="0" max="1" step="0.05" value="${c.particleIntensity}" />
        </div>
      </div>
    `;
  }

  if (activeTab === "type") {
    return `
      <div class="group">
        <div class="group-label">Font &amp; Weight</div>
        <div class="row">
          <span class="row-label">Font Family</span>
          <select id="sel-font">
            ${FONT_OPTIONS.map(
              (f) => `<option value="${f.value}" ${c.fontFamily === f.value ? "selected" : ""}>${f.label}</option>`
            ).join("")}
          </select>
        </div>
        <div class="row">
          <span class="row-label">Font Weight</span>
          <select id="sel-weight">
            ${WEIGHT_OPTIONS.map(
              (w) => `<option value="${w.value}" ${c.fontWeight === w.value ? "selected" : ""}>${w.label}</option>`
            ).join("")}
          </select>
        </div>
        <div class="seg" id="italic-seg" style="margin-top: 10px;">
          <button data-italic="alternating" class="${c.italicMode === "alternating" ? "active" : ""}">Auto Italic</button>
          <button data-italic="italic" class="${c.italicMode === "italic" ? "active" : ""}">Always Italic</button>
          <button data-italic="upright" class="${c.italicMode === "upright" ? "active" : ""}">Upright</button>
        </div>
      </div>

      <div class="group">
        <div class="group-label">Fisheye Lens &amp; Sizing</div>
        <div class="slider-row">
          <div class="slider-head"><span>Fisheye Distortion</span><span id="val-distort">${Math.round(c.distortionStrength * 100)}%</span></div>
          <input type="range" id="rng-distort" min="0" max="1" step="0.02" value="${c.distortionStrength}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Distortion Radius</span><span id="val-radius">${Math.round(c.distortionRadius * 100)}%</span></div>
          <input type="range" id="rng-radius" min="0.4" max="1.6" step="0.02" value="${c.distortionRadius}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Typography Scale</span><span id="val-scale">${Math.round(c.textScale * 100)}%</span></div>
          <input type="range" id="rng-scale" min="0.65" max="1.35" step="0.02" value="${c.textScale}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Text Width</span><span id="val-width">${Math.round(c.textWidth * 100)}%</span></div>
          <input type="range" id="rng-width" min="0.55" max="1.15" step="0.02" value="${c.textWidth}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Supporting Word Scale</span><span id="val-support">${Math.round(c.supportingScale * 100)}%</span></div>
          <input type="range" id="rng-support" min="0.6" max="1.4" step="0.02" value="${c.supportingScale}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Transition Speed</span><span id="val-speed">${c.transitionSpeed.toFixed(2)}×</span></div>
          <input type="range" id="rng-speed" min="0.5" max="2" step="0.05" value="${c.transitionSpeed}" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Motion Blur</span><span id="val-tblur">${Math.round(c.blurIntensity * 100)}%</span></div>
          <input type="range" id="rng-tblur" min="0" max="1" step="0.02" value="${c.blurIntensity}" />
        </div>
      </div>
    `;
  }

  // system tab
  const selectedMon = c.targetMonitor ?? 0;
  return `
    <div class="group">
      <div class="group-label">Display &amp; Desktop</div>
      <div class="row">
        <span class="row-label">Target Monitor</span>
        <select id="sel-monitor">
          ${
            monitors.length
              ? monitors
                  .map(
                    (m) =>
                      `<option value="${m.index}" ${selectedMon === m.index ? "selected" : ""}>${escapeHtml(m.label)}</option>`
                  )
                  .join("")
              : `<option value="0">Display 1 (Primary)</option>`
          }
        </select>
      </div>
      <label class="switch">
        <span>Attach behind desktop icons</span>
        <input type="checkbox" id="chk-attach" ${c.attachToDesktop ? "checked" : ""} />
      </label>
    </div>

    <div class="group">
      <div class="group-label">Performance</div>
      <div class="seg" id="fps-seg">
        <button data-fps="60" class="${c.targetFps > 30 ? "active" : ""}">60 FPS Smooth</button>
        <button data-fps="30" class="${c.targetFps <= 30 ? "active" : ""}">30 FPS Power Saver</button>
      </div>
    </div>

    <div class="group">
      <div class="group-label">Lyrics Source</div>
      <div class="btn-pair">
        <button class="action-btn" id="btn-reload">Reload Lyrics</button>
        <button class="action-btn" id="btn-import">Import LRC / TTML / SRT</button>
      </div>
      <input type="file" id="file-import" accept=".ttml,.lrc,.srt,.vtt,.txt" hidden />
      <div class="hint">${escapeHtml(lyricStatus)}</div>
    </div>
  `;
}

function render(): void {
  if (!config) return;
  const c = config;
  const statusLabel = previewActive ? "Previewing" : media.isPlaying ? "Playing" : "Idle";

  root.innerHTML = `
    <div class="top-shell">
      <div class="head-row">
        <div class="brand">
          <span class="brand-mark">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="3.5" />
            </svg>
          </span>
          <h1>Ficheye Lyrics</h1>
        </div>
        <div class="head-actions">
          <span class="status-dot ${media.isPlaying || previewActive ? "playing" : ""}">
            <i></i>${statusLabel}
          </span>
        </div>
      </div>

      <div class="now-bar">
        <div class="now-left">
          <div class="art-thumb">
            ${
              currentArtUrl
                ? `<img src="${currentArtUrl}" alt="" />`
                : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`
            }
          </div>
          <div class="now-meta">
            <div class="now-title">${media.title ? escapeHtml(media.title) : "No active track"}</div>
            <div class="now-sub">${media.artist ? escapeHtml(media.artist) : escapeHtml(lyricStatus)}</div>
          </div>
        </div>
        <div class="now-btns">
          <button id="btn-preview" class="mini-btn ${previewActive ? "active" : ""}">
            ${previewActive ? "Stop Demo" : "Preview"}
          </button>
          <button id="btn-enable" class="mini-btn ${c.enabled ? "active" : ""}">
            ${c.enabled ? "On" : "Paused"}
          </button>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button class="tab-btn ${activeTab === "stage" ? "active" : ""}" data-tab="stage">Stage</button>
        <button class="tab-btn ${activeTab === "shader" ? "active" : ""}" data-tab="shader">Shader</button>
        <button class="tab-btn ${activeTab === "type" ? "active" : ""}" data-tab="type">Typography</button>
        <button class="tab-btn ${activeTab === "system" ? "active" : ""}" data-tab="system">Desktop</button>
      </div>
    </div>

    <div class="panel-scroll" id="panel-scroll">
      ${renderTabBody(c)}
    </div>
  `;

  bindEvents();
}

function bindEvents(): void {
  if (!config) return;

  document.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = (btn as HTMLButtonElement).dataset.tab as TabId;
      render();
    });
  });

  document.getElementById("btn-enable")?.addEventListener("click", () => {
    if (!config) return;
    config.enabled = !config.enabled;
    saveConfig(true);
    render();
  });

  document.getElementById("btn-preview")?.addEventListener("click", async () => {
    previewActive = !previewActive;
    await invoke("set_preview_active", { active: previewActive });
    render();
  });

  (document.getElementById("sel-monitor") as HTMLSelectElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.targetMonitor = parseInt((e.target as HTMLSelectElement).value, 10);
    saveConfig(true);
  });

  document.querySelectorAll("#mode-seg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!config) return;
      config.mode = (btn as HTMLButtonElement).dataset.mode as VisualMode;
      saveConfig(true);
      render();
    });
  });

  document.querySelectorAll("#layout-seg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!config) return;
      config.layout = (btn as HTMLButtonElement).dataset.layout as LayoutMode;
      saveConfig(true);
      render();
    });
  });

  document.querySelectorAll("#glow-seg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!config) return;
      config.glowMode = (btn as HTMLButtonElement).dataset.glow as GlowMode;
      saveConfig(true);
      render();
    });
  });

  document.querySelectorAll("#swatches .swatch").forEach((el) => {
    el.addEventListener("click", () => {
      if (!config) return;
      const id = (el as HTMLButtonElement).dataset.preset;
      const preset = COLOR_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      config.colorPreset = preset.id;
      config.colorHighlight = preset.highlight;
      config.colorLyrics = preset.lyrics;
      config.colorSurrounding = preset.surrounding;
      config.useAlbumColors = false;
      config.useAlbumArtBg = false;
      saveConfig(true);
      render();
    });
  });

  (document.getElementById("col-highlight") as HTMLInputElement)?.addEventListener("input", (e) => {
    if (!config) return;
    config.colorHighlight = (e.target as HTMLInputElement).value;
    config.useAlbumColors = false;
    saveConfig();
  });
  (document.getElementById("col-lyrics") as HTMLInputElement)?.addEventListener("input", (e) => {
    if (!config) return;
    config.colorLyrics = (e.target as HTMLInputElement).value;
    config.useAlbumColors = false;
    saveConfig();
  });
  (document.getElementById("col-surrounding") as HTMLInputElement)?.addEventListener("input", (e) => {
    if (!config) return;
    config.colorSurrounding = (e.target as HTMLInputElement).value;
    config.useAlbumColors = false;
    saveConfig();
  });

  (document.getElementById("chk-album-colors") as HTMLInputElement)?.addEventListener("change", (e) => {
    if (!config) return;
    const on = (e.target as HTMLInputElement).checked;
    config.useAlbumColors = on;
    config.useAlbumArtBg = on;
    saveConfig(true);
    render();
  });

  (document.getElementById("sel-anim-style") as HTMLSelectElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.animationStyle = (e.target as HTMLSelectElement).value as AnimationStyle;
    saveConfig(true);
  });

  (document.getElementById("chk-album-card") as HTMLInputElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.showAlbumCard = (e.target as HTMLInputElement).checked;
    saveConfig(true);
  });

  (document.getElementById("sel-font") as HTMLSelectElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.fontFamily = (e.target as HTMLSelectElement).value;
    saveConfig(true);
  });

  (document.getElementById("sel-weight") as HTMLSelectElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.fontWeight = parseInt((e.target as HTMLSelectElement).value, 10);
    saveConfig(true);
  });

  document.querySelectorAll("#italic-seg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!config) return;
      config.italicMode = (btn as HTMLButtonElement).dataset.italic as ItalicMode;
      saveConfig(true);
      render();
    });
  });

  document.querySelectorAll("#fps-seg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!config) return;
      config.targetFps = parseInt((btn as HTMLButtonElement).dataset.fps || "60", 10);
      saveConfig(true);
      render();
    });
  });

  const bindRange = (
    id: string,
    labelId: string,
    format: (v: number) => string,
    apply: (v: number) => void
  ) => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (!input) return;
    input.addEventListener("input", () => {
      if (!config) return;
      const v = parseFloat(input.value);
      apply(v);
      const lbl = document.getElementById(labelId);
      if (lbl) lbl.textContent = format(v);
      saveConfig(false);
    });
    input.addEventListener("change", () => saveConfig(true));
  };

  bindRange("rng-warp", "val-warp", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.warpIntensity = v;
  });
  bindRange("rng-aspeed", "val-aspeed", (v) => `${v.toFixed(2)}×`, (v) => {
    if (config) config.animationSpeed = v;
  });
  bindRange("rng-blur", "val-blur", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.bgBlurStrength = v;
  });
  bindRange("rng-offset", "val-offset", (v) => `${Math.round(v) >= 0 ? "+" : ""}${Math.round(v)}ms`, (v) => {
    if (config) config.syncOffsetMs = Math.round(v);
  });
  bindRange("rng-brightness", "val-brightness", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.bgBrightness = v;
  });
  bindRange("rng-glow", "val-glow", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.glowIntensity = v;
  });
  bindRange("rng-grain", "val-grain", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.grainStrength = v;
  });
  bindRange("rng-particles", "val-particles", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.particleIntensity = v;
  });
  bindRange("rng-distort", "val-distort", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.distortionStrength = v;
  });
  bindRange("rng-radius", "val-radius", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.distortionRadius = v;
  });
  bindRange("rng-scale", "val-scale", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.textScale = v;
  });
  bindRange("rng-width", "val-width", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.textWidth = v;
  });
  bindRange("rng-support", "val-support", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.supportingScale = v;
  });
  bindRange("rng-speed", "val-speed", (v) => `${v.toFixed(2)}×`, (v) => {
    if (config) config.transitionSpeed = v;
  });
  bindRange("rng-tblur", "val-tblur", (v) => `${Math.round(v * 100)}%`, (v) => {
    if (config) config.blurIntensity = v;
  });
  bindRange("rng-delay", "val-delay", (v) => `${Math.round(v)}s`, (v) => {
    if (config) config.pauseFadeDelaySecs = Math.round(v);
  });

  (document.getElementById("chk-attach") as HTMLInputElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.attachToDesktop = (e.target as HTMLInputElement).checked;
    saveConfig(true);
  });

  (document.getElementById("chk-doodles") as HTMLInputElement)?.addEventListener("change", (e) => {
    if (!config) return;
    config.showDoodleIcons = (e.target as HTMLInputElement).checked;
    saveConfig(true);
  });

  document.getElementById("btn-reload")?.addEventListener("click", async () => {
    lyricStatus = "Reloading lyrics...";
    render();
    await invoke("reload_lyrics");
  });

  const fileInput = document.getElementById("file-import") as HTMLInputElement;
  document.getElementById("btn-import")?.addEventListener("click", () => {
    fileInput?.click();
  });
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      lyricStatus = `File too large (max 1 MB): ${file.name}`;
      render();
      fileInput.value = "";
      return;
    }
    try {
      const content = await file.text();
      const parsed = await invoke<SyncedLyrics>("import_local_lyrics", {
        filename: file.name,
        content,
      });
      lyricStatus = `Imported ${parsed.lines.length} lines from ${file.name}`;
    } catch (err) {
      lyricStatus = err instanceof Error ? err.message : String(err);
    }
    render();
    fileInput.value = "";
  });
}

function formatLyricStatus(l: SyncedLyrics): string {
  if (l.instrumental) return "Instrumental";
  if (!l.lines.length) return "No synced lyrics found";
  const srcLabel =
    l.source === "betterlyrics"
      ? "BetterLyrics"
      : l.source === "lrclib"
      ? "LRCLIB"
      : l.source;
  return `${l.lines.length} lines (${srcLabel}${l.isWordSynced ? " · word-synced" : ""})`;
}

async function init(): Promise<void> {
  const [cfg, mons, med, lyr, art] = await Promise.all([
    invoke<AppConfig>("get_config"),
    invoke<MonitorInfo[]>("list_monitors"),
    invoke<MediaSnapshot>("get_current_media"),
    invoke<SyncedLyrics>("get_current_lyrics"),
    invoke<string | null>("get_current_album_art"),
  ]);
  config = cfg;
  monitors = mons;
  media = med;
  currentArtUrl = art;
  lyricStatus = formatLyricStatus(lyr);

  render();

  await listen<AppConfig>("config-updated", (e) => {
    config = e.payload;
  });

  await listen<MediaSnapshot>("media-tick", (e) => {
    const changed = e.payload.title !== media.title || e.payload.isPlaying !== media.isPlaying;
    media = e.payload;
    if (changed) render();
  });

  await listen<string | null>("album-art-updated", (e) => {
    if (e.payload !== currentArtUrl) {
      currentArtUrl = e.payload;
      render();
    }
  });

  await listen<SyncedLyrics>("lyrics-loaded", (e) => {
    lyricStatus = formatLyricStatus(e.payload);
    render();
  });
}

void init();
