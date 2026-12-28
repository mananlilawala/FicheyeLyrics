<div align="center">

# Ficheye Lyrics

**Bring your Windows desktop to life with time-synced lyrics and flowing album-art shaders.**

[![Release](https://img.shields.io/github/v/release/mananlilawala/FicheyeLyrics?style=for-the-badge&color=38bdf8)](https://github.com/mananlilawala/FicheyeLyrics/releases/latest)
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
- **Behind-the-Icons Wallpaper Layer**: Attaches cleanly to the Windows `WorkerW` desktop wallpaper layer so your desktop icons and taskbar stay fully interactive.
- **Lightweight Tray & Floating Pill**: Runs quietly in the system tray with a minimal floating control pill (`pill.html`) and a dedicated settings window (`settings.html`).
- **Zero-Config Experience**: Works out of the box with major Windows media players without requiring API keys or browser extensions.

## Supported Media Players

Works with any player that reports playback state to Windows SMTC, including:

- **Spotify** (Desktop & Microsoft Store)
- **Apple Music** (Windows app)
- **YouTube Music** (Desktop / Chromium PWA)

## Installation (Windows 10 / 11)

1. Go to the [Latest Release](https://github.com/mananlilawala/FicheyeLyrics/releases/latest).
2. Download either:
   - **`FicheyeLyrics-Setup.exe`** — standard Windows installer
   - **`FicheyeLyrics.exe`** — standalone portable executable
3. Launch **Ficheye Lyrics** and start playing music. Control playback or open settings from the system tray icon or floating pill.

## Architecture

| Layer | Tech | Responsibility |
| :--- | :--- | :--- |
| **Desktop Shell** | Rust + Tauri v2 | Window management, `WorkerW` wallpaper attachment, system tray, and config persistence |
| **Media Watcher** | Windows SMTC (`src-tauri/src/media_watcher.rs`) | Real-time track metadata, playback state, timeline position, and album art |
| **Lyrics & Palette** | Rust (`lyrics.rs`, `palette.rs`) | Synced lyrics fetching/parsing and dominant color extraction |
| **Visuals** | TypeScript + WebGL (`src/renderer/`) | Fullscreen shaders (`kawase`, `fisheye`, `background`, `tint`) and typography engine |

### Project Layout

```text
FicheyeLyrics/
├── src/            # WebGL renderer, shaders, pill & settings UI
├── src-tauri/      # Rust backend, Windows SMTC watcher, WorkerW integration
├── landing/        # Project landing page
├── assets/         # Showcase media
├── index.html      # Wallpaper canvas entry
├── pill.html       # Floating control pill entry
└── settings.html   # Settings window entry
```

## Getting Started (Development)

### Prerequisites

- **Windows 10 or 11**
- **Node.js** (v18+)
- **Rust & Cargo** (for Tauri v2)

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

## Author & Links

- Built by [Manan Lilawala](https://github.com/mananlilawala)
- Website: [ficheye-lyrics.vercel.app](https://ficheye-lyrics.vercel.app)
- Portfolio: [mananlilawala](https://github.com/mananlilawala/my_portfolio)

## Privacy

Ficheye Lyrics does not use analytics, crash reporting, telemetry, or user accounts. Track detection runs locally via Windows System Media Transport Controls (SMTC), and settings, per-track lyric offsets, and cached lyrics are stored locally on your machine.

When a track plays (or when you change fonts), the app contacts the following external services:

| Service | Data Sent | When |
| :--- | :--- | :--- |
| **BetterLyrics** (`api.betterlyrics.org`) & **Boidu Lyrics** (`lyrics-api.boidu.dev`) | Track title, artist, and duration in seconds | When a new track starts and no cached or imported lyrics exist |
| **LRCLIB** (`lrclib.net`) | Track title, artist, album, and duration (or title + artist search query) | Fallback when BetterLyrics/Boidu returns no lyrics |
| **Boidu Artwork** (`artwork.boidu.dev`) | Cleaned track title, artist, optional album, and duration | When a track starts, to fetch high-res static or animated MP4 cover art |
| **iTunes Search** (`itunes.apple.com`) & **Deezer** (`api.deezer.com`) | Cleaned track title and artist | Fallback album art search when Windows SMTC does not provide a thumbnail |
| **Google Fonts** (`fonts.googleapis.com`, `fonts.gstatic.com`) | Standard HTTP font stylesheet/file requests | `Plus Jakarta Sans` at wallpaper startup (`index.html`); other font families on demand when selected in Settings |

## License

Licensed under the [MIT License](./LICENSE) (c) 2026 Manan Lilawala.
