# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are aesthetic desk-setup enthusiasts customizing their Windows 10/11 desktop backgrounds while listening to music.

## Product Purpose

Fisheye Lyrics turns the active Windows desktop background into a live, music-synced lyric and album-art stage without requiring an open browser tab or Electron runtime.

## Positioning

Unlike browser extensions that only style a single web player tab, Fisheye Lyrics attaches behind Windows desktop icons (`WorkerW` mode) and renders real-time Kawarp half-float (`RGBA16F`) WebGL2 fluid shaders alongside 30 kinetic fisheye lyric animations driven automatically by Windows System Media Transport Controls (SMTC).

## Operating Context

- Runs natively on Windows 10 / 11 (x64) via Tauri v2 + WebView2 and WebGL2, sitting behind desktop icons (`WorkerW`) or toggling fullscreen.
- Controlled through a system tray menu, an auto-hiding top-center hover pill (`pill.html`), and a live Settings window (`settings.html`).
- Automatically tracks any Windows SMTC media source (Spotify, Apple Music, YouTube Music, browsers, etc.), fetches word-level TTML lyrics from BetterLyrics with LRCLIB and local `.ttml` / `.lrc` / `.srt` / `.vtt` import fallbacks, and supports Apple Music animated square MP4 covers.

## Capabilities and Constraints

- Free, local Windows 10/11 desktop application distributed directly as standalone and installer `.exe` downloads (`no ads`, `no account`, `no telemetry`).
- Pre-configured release defaults: `Kinetic Stage` (`fisheye_visual`), `Album Card + Lyrics` (`split` layout), `Clear Flow` shader glow (`42%` warp, `78%` Kawase blur, `92%` glow, `4%` film grain), `Instrument Serif` (`Bold 700`, `Upright`), `62%` fisheye distortion, `0%` motion blur, `60 FPS`, and `WorkerW` desktop attachment.
- Real-time GPU rendering (`60 FPS` or `30 FPS` power-saver cap), multi-monitor target selection, and pause fade delay.
- Undecided / unverified facts (do not invent): public domain URL, external user count, third-party testimonials, or paid tiers.

## Brand Commitments

- Name: **Fisheye Lyrics** (`Fisheye Lyrics Wallpaper`).
- Standing direction preference: category-standard dark desktop software presentation sitting alongside `https://betterlyrics.org/`, `https://greed.best/`, and `https://adoomi.dev/` (quiet obsidian surfaces, hairline structure, crisp functional clarity).
- Anti-AI-slop discipline: no synthetic stats, fake reviews, gradient text, eyebrow kickers, or decorative clutter.

## Evidence on Hand

- Standalone executable: `landing/downloads/FisheyeLyrics.exe` (14.8 MB, built from `src-tauri/target/release/fisheye-lyrics-wallpaper.exe`).
- Windows NSIS setup installer: `landing/downloads/FisheyeLyrics-Setup.exe` (3.69 MB, built from `src-tauri/target/release/bundle/nsis/Fisheye Lyrics_0.1.0_x64-setup.exe`).
- MSI installer: `src-tauri/target/release/bundle/msi/Fisheye Lyrics_0.1.0_x64_en-US.msi` (5.28 MB).
- Core application source: `index.html`, `settings.html`, `pill.html`, `src/`, `src-tauri/`.
- Existing landing page target: `landing/index.html`, `landing/styles.css`, `landing/app.js`.
- Verified absence: no customer testimonials, analytics/user metrics, or custom photography/video recordings in repo yet.

## Product Principles

- **Desktop-native restraint:** stay lightweight behind desktop icons and fade cleanly when music stops.
- **Craft over noise:** real-time shader fluidity and crisp typography lead; never pad surfaces with generic marketing claims.
- **Zero-friction setup:** ship ready-to-run `.exe` downloads with tuned defaults from first launch.
