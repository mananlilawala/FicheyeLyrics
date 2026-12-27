import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { MediaSnapshot } from "../types";

const shell = document.getElementById("pill-shell") as HTMLDivElement;
const artImg = document.getElementById("pill-art") as HTMLImageElement;
const artFallback = document.getElementById("pill-art-fallback") as HTMLDivElement;
const titleEl = document.getElementById("pill-title") as HTMLDivElement;
const artistEl = document.getElementById("pill-artist") as HTMLDivElement;
const icoPlay = document.getElementById("ico-play") as unknown as SVGElement;
const icoPause = document.getElementById("ico-pause") as unknown as SVGElement;
const icoEnterFs = document.getElementById("ico-enter-fs") as unknown as SVGElement;
const icoExitFs = document.getElementById("ico-exit-fs") as unknown as SVGElement;
const btnFull = document.getElementById("btn-full") as HTMLButtonElement;

function isTauriEnv(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function setArt(url: string | null): void {
  if (!url) {
    artImg.classList.remove("loaded");
    artImg.removeAttribute("src");
    artFallback.style.display = "flex";
    return;
  }
  artImg.src = url;
  artImg.classList.add("loaded");
  artFallback.style.display = "none";
}

function setMedia(snap: MediaSnapshot): void {
  titleEl.textContent = snap.title || "No music playing";
  artistEl.textContent = snap.artist || (snap.hasSession ? "Now Playing" : "Hover top edge");
  icoPlay.style.display = snap.isPlaying ? "none" : "block";
  icoPause.style.display = snap.isPlaying ? "block" : "none";
}

function setFullscreenState(fs: boolean): void {
  icoEnterFs.style.display = fs ? "none" : "block";
  icoExitFs.style.display = fs ? "block" : "none";
  btnFull.classList.toggle("active", fs);
}

async function init(): Promise<void> {
  if (!isTauriEnv()) {
    // Browser preview helper: ?open=1 shows pill immediately for screenshot verification
    titleEl.textContent = "Midnight Horizon";
    artistEl.textContent = "Fisheye Demo";
    icoPlay.style.display = "none";
    icoPause.style.display = "block";
    if (new URLSearchParams(window.location.search).get("open") === "1") {
      shell.classList.add("open");
    }
    return;
  }

  try {
    const snap = await invoke<MediaSnapshot>("get_current_media");
    setMedia(snap);
    const art = await invoke<string | null>("get_current_album_art");
    setArt(art);
    const fs = await invoke<boolean>("get_fullscreen");
    setFullscreenState(fs);
  } catch (err) {
    console.warn("Pill init warning:", err);
  }

  await listen<boolean>("pill-hover", (e) => {
    shell.classList.toggle("open", e.payload);
  });

  await listen<MediaSnapshot>("media-tick", (e) => {
    setMedia(e.payload);
  });

  await listen<string | null>("album-art-updated", (e) => {
    setArt(e.payload);
  });

  await listen<boolean>("fullscreen-changed", (e) => {
    setFullscreenState(e.payload);
  });

  const bindBtn = (el: HTMLElement | null, run: () => Promise<unknown>) => {
    if (!el) return;
    let lastRun = 0;
    // Use pointerup with a short de-dupe guard: a click near the closing edge can be lost,
    // and pointerup fires as soon as the press ends with no extra delay.
    el.addEventListener("pointerup", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const now = performance.now();
      if (now - lastRun < 180) return;
      lastRun = now;
      void run().catch((err) => console.warn("pill control failed:", err));
    });
  };
  bindBtn(document.getElementById("btn-prev"), () => invoke("media_control", { action: "prev" }));
  bindBtn(document.getElementById("btn-play"), () => {
    const currentlyPaused = icoPlay.style.display !== "none";
    icoPlay.style.display = currentlyPaused ? "none" : "block";
    icoPause.style.display = currentlyPaused ? "block" : "none";
    return invoke("media_control", { action: "play_pause" });
  });
  bindBtn(document.getElementById("btn-next"), () => invoke("media_control", { action: "next" }));
  bindBtn(btnFull, () => invoke("toggle_fullscreen"));
  bindBtn(document.getElementById("btn-settings"), () => invoke("open_settings_window"));
}

void init();
