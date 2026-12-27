<div align="center">

# Ficheye Lyrics

**Bring your Windows desktop to life with time-synced lyrics and flowing album-art shaders.**

[![Windows](https://img.shields.io/badge/Platform-Windows%2010%20%26%2011-0078D6?style=for-the-badge&logo=windows)](https://github.com/mananlilawala/FicheyeLyrics/releases/latest)
[![Tauri](https://img.shields.io/badge/Tauri-v2-FFC131?style=for-the-badge&logo=tauri&logoColor=black)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Native%20Backend-000000?style=for-the-badge&logo=rust)](https://www.rust-lang.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-WebGL%20Renderer-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[Live Website](https://ficheye-lyrics.vercel.app) · [Download Latest Release](https://github.com/mananlilawala/FicheyeLyrics/releases/latest) · [Report a Bug](https://github.com/mananlilawala/FicheyeLyrics/issues)

<br />

<img src="./assets/demo.gif" alt="Ficheye Lyrics Showcase" width="100%" />

</div>

---

## What is Ficheye Lyrics?

**Ficheye Lyrics** turns your Windows desktop wallpaper into a live music stage. It embeds a borderless WebGL canvas directly behind your desktop icons (`WorkerW`), automatically extracting colors from your current album art and rendering smooth, time-synced lyrics in real time.

No extra windows cluttering your screen — just press play on **Spotify**, **Apple Music**, or **YouTube Music**, and your desktop reacts.

## Key Features

- **Automatic Media Sync (SMTC)**: Hooks into the Windows System Media Transport Controls API to detect track changes, album art, and exact playback timestamps.
- **Custom WebGL Shader Pipeline**: Multi-pass rendering with Kawase blur, dynamic album-art palette extraction, tinting, and fisheye typography distortion.
- **Behind-the-Icons Wallpaper Layer**: Attaches cleanly to the Windows desktop wallpaper layer so your desktop icons and taskbar remain interactive.
- **Lightweight Tray & Floating Pill**: Runs quietly in the system tray with a minimal floating control pill and a dedicated settings window.
- **Zero-Config Experience**: Works out of the box with major Windows media players without requiring API keys or browser extensions.

## Architecture

| Layer | Tech | Responsibility |
| :--- | :--- | :--- |
| **Desktop Shell** | Rust + Tauri v2 | Window management, `WorkerW` wallpaper attachment, system tray, and config persistence |
| **Media Watcher** | Windows SMTC (`src-tauri/src/media_watcher.rs`) | Real-time track metadata, playback state, timeline position, and album art |
| **Lyrics & Palette** | Rust (`lyrics.rs`, `palette.rs`) | Synced lyrics fetching/parsing and dominant color extraction |
| **Visuals** | TypeScript + WebGL (`src/renderer/`) | Fullscreen shaders (`kawase`, `fisheye`, `background`, `tint`) and typography engine |

## Getting Started (Development)

### Prerequisites

- **Windows 10 or 11**
- **Node.js** (v18+)
- **Rust & Cargo** (for Tauri)

### Run Locally

```bash
# Install dependencies
npm install

# Start the Tauri app in development mode
npm run tauri dev
```

### Build for Production

```bash
npm run tauri build
```

## License

Built by [Manan Lilawala](https://github.com/mananlilawala).
