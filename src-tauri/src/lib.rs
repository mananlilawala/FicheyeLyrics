mod config;
mod http_utils;
mod lyrics;
mod media_watcher;
mod palette;
mod tray;
mod wallpaper;

use config::{load_config, save_config, AppConfig};
use lyrics::{fetch_lyrics, parse_local_file_content, SyncedLyrics};
use media_watcher::{
    fetch_hires_album_art, fetch_track_artwork_fast, now_epoch_ms, read_current_media,
    send_media_command, MediaSnapshot,
};
use palette::AlbumPalette;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tokio::sync::Notify;
use wallpaper::MonitorInfo;

pub struct SharedState {
    pub config: Mutex<AppConfig>,
    pub current_media: Mutex<MediaSnapshot>,
    pub current_lyrics: Mutex<SyncedLyrics>,
    pub current_palette: Mutex<AlbumPalette>,
    pub current_album_art: Mutex<Option<String>>,
    pub current_animated_art: Mutex<Option<String>>,
    pub preview_active: Mutex<bool>,
    pub is_fullscreen: Mutex<bool>,
    pub is_wallpaper_visible: Mutex<bool>,
    pub media_wake: Arc<Notify>,
}

pub fn open_settings(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

pub fn toggle_enabled(app: &AppHandle) {
    let state = app.state::<SharedState>();
    let updated = {
        let mut cfg = state.config.lock().unwrap();
        cfg.enabled = !cfg.enabled;
        let _ = save_config(&cfg);
        cfg.clone()
    };
    let _ = app.emit("config-updated", &updated);
    if !updated.enabled {
        if let Some(wp) = app.get_webview_window("wallpaper") {
            let _ = wp.emit("visibility-change", false);
        }
    }
}

#[tauri::command]
fn get_config(state: State<SharedState>) -> AppConfig {
    state.config.lock().unwrap().clone()
}

#[tauri::command]
fn list_monitors() -> Vec<MonitorInfo> {
    wallpaper::list_monitors()
}

#[tauri::command]
fn update_config(app: AppHandle, state: State<SharedState>, config: AppConfig) -> Result<(), String> {
    let (prev_attach, prev_monitor) = {
        let mut cfg = state.config.lock().unwrap();
        let old = (cfg.attach_to_desktop, cfg.target_monitor);
        *cfg = config.clone();
        old
    };
    save_config(&config)?;

    if let Some(wp) = app.get_webview_window("wallpaper") {
        let is_fs = *state.is_fullscreen.lock().unwrap();
        if !is_fs {
            if prev_attach != config.attach_to_desktop {
                if config.attach_to_desktop {
                    let _ = wallpaper::attach(&wp, config.target_monitor);
                } else {
                    wallpaper::detach(&wp, config.target_monitor);
                    wallpaper::set_visible(&wp, config.enabled);
                }
            } else if prev_monitor != config.target_monitor {
                wallpaper::reposition(&wp, config.target_monitor, config.attach_to_desktop);
            }
        } else if prev_monitor != config.target_monitor {
            wallpaper::set_fullscreen(&wp, config.target_monitor, true, config.attach_to_desktop);
        }
    }
    if prev_monitor != config.target_monitor {
        if let Some(pill) = app.get_webview_window("pill") {
            wallpaper::position_pill(&pill, config.target_monitor);
        }
    }

    let _ = app.emit("config-updated", &config);
    Ok(())
}

#[tauri::command]
fn get_current_media(state: State<SharedState>) -> MediaSnapshot {
    state.current_media.lock().unwrap().clone()
}

#[tauri::command]
fn get_current_lyrics(state: State<SharedState>) -> SyncedLyrics {
    state.current_lyrics.lock().unwrap().clone()
}

#[tauri::command]
fn get_current_palette(state: State<SharedState>) -> AlbumPalette {
    state.current_palette.lock().unwrap().clone()
}

#[tauri::command]
fn get_current_album_art(state: State<SharedState>) -> Option<String> {
    state.current_album_art.lock().unwrap().clone()
}

#[tauri::command]
fn get_current_animated_art(state: State<SharedState>) -> Option<String> {
    state.current_animated_art.lock().unwrap().clone()
}

#[tauri::command]
fn get_wallpaper_visible(state: State<SharedState>) -> bool {
    *state.is_wallpaper_visible.lock().unwrap()
}

#[tauri::command]
fn set_preview_active(app: AppHandle, state: State<SharedState>, active: bool) {
    *state.preview_active.lock().unwrap() = active;
    let cfg = state.config.lock().unwrap().clone();
    if let Some(wp) = app.get_webview_window("wallpaper") {
        if active {
            wallpaper::keep_bottom(&wp, cfg.target_monitor, cfg.attach_to_desktop);
            wallpaper::set_visible(&wp, true);
        }
        let _ = wp.emit("preview-mode", active);
    }
}

#[tauri::command]
fn import_local_lyrics(
    app: AppHandle,
    state: State<SharedState>,
    filename: String,
    content: String,
) -> Result<SyncedLyrics, String> {
    if content.len() > http_utils::MAX_LYRIC_FILE_BYTES {
        return Err(format!(
            "Lyric file too large (max {} KB)",
            http_utils::MAX_LYRIC_FILE_BYTES / 1024
        ));
    }
    let duration_ms = state.current_media.lock().unwrap().duration_ms;
    let parsed = parse_local_file_content(&filename, &content, duration_ms);
    *state.current_lyrics.lock().unwrap() = parsed.clone();
    let _ = app.emit("lyrics-loaded", &parsed);
    Ok(parsed)
}

#[tauri::command]
async fn media_control(state: State<'_, SharedState>, action: String) -> Result<(), String> {
    let wake = state.media_wake.clone();
    let act = action.clone();
    tokio::task::spawn_blocking(move || send_media_command(&act))
        .await
        .map_err(|e| e.to_string())??;
    // Wake the media loop right away and again after SMTC updates from the player
    wake.notify_one();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(160)).await;
        wake.notify_one();
        tokio::time::sleep(Duration::from_millis(260)).await;
        wake.notify_one();
    });
    Ok(())
}

#[tauri::command]
fn get_fullscreen(state: State<SharedState>) -> bool {
    *state.is_fullscreen.lock().unwrap()
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle, state: State<SharedState>) -> bool {
    let next = {
        let mut fs = state.is_fullscreen.lock().unwrap();
        *fs = !*fs;
        *fs
    };
    let cfg = state.config.lock().unwrap().clone();
    if next {
        *state.is_wallpaper_visible.lock().unwrap() = true;
    }
    if let Some(wp) = app.get_webview_window("wallpaper") {
        wallpaper::set_fullscreen(&wp, cfg.target_monitor, next, cfg.attach_to_desktop);
        if next {
            wallpaper::set_visible(&wp, true);
            let _ = wp.emit("visibility-change", true);
        }
    }
    if let Some(pill) = app.get_webview_window("pill") {
        wallpaper::position_pill(&pill, cfg.target_monitor);
    }
    let _ = app.emit("fullscreen-changed", next);
    next
}

#[tauri::command]
fn open_settings_window(app: AppHandle) {
    open_settings(&app);
}

#[tauri::command]
async fn reload_lyrics(app: AppHandle, state: State<'_, SharedState>) -> Result<SyncedLyrics, String> {
    let media = state.current_media.lock().unwrap().clone();
    let fetched = fetch_lyrics(
        &media.title,
        &media.artist,
        &media.album,
        media.duration_ms,
        true,
    )
    .await;
    *state.current_lyrics.lock().unwrap() = fetched.clone();
    let _ = app.emit("lyrics-loaded", &fetched);
    Ok(fetched)
}

fn spawn_media_loop(app: AppHandle, media_wake: Arc<Notify>) {
    tauri::async_runtime::spawn(async move {
        let mut last_art_track_key = String::new();
        let mut has_art_for_track = false;
        let mut last_thumb_hash: u64 = 0;
        let mut prev_track_thumb_hash: u64 = 0;
        let mut track_switched_at_ms: u64 = 0;
        let mut last_emitted_track = String::new();
        let mut last_playing = false;
        let mut paused_since_ms: Option<u64> = None;
        let mut last_session_seen_ms: Option<u64> = None;
        let mut last_track_switch_ms: Option<u64> = None;
        let mut window_shown = false;
        let visibility_gen = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));

        loop {
            let mut key_copy = last_art_track_key.clone();
            let mut has_art_copy = has_art_for_track;
            let mut hash_copy = last_thumb_hash;
            let mut prev_hash_copy = prev_track_thumb_hash;
            let mut switch_ms_copy = track_switched_at_ms;
            let poll = tokio::task::spawn_blocking(move || {
                let res = read_current_media(
                    &mut key_copy,
                    &mut has_art_copy,
                    &mut hash_copy,
                    &mut prev_hash_copy,
                    &mut switch_ms_copy,
                );
                (res, key_copy, has_art_copy, hash_copy, prev_hash_copy, switch_ms_copy)
            })
            .await;

            let (poll_res, new_key, new_has_art, new_hash, new_prev_hash, new_switch_ms) = match poll {
                Ok(hex) => hex,
                Err(_) => {
                    tokio::time::sleep(Duration::from_millis(500)).await;
                    continue;
                }
            };
            last_art_track_key = new_key;
            has_art_for_track = new_has_art;
            last_thumb_hash = new_hash;
            prev_track_thumb_hash = new_prev_hash;
            track_switched_at_ms = new_switch_ms;
            let mut media = poll_res.snapshot;

            let state = app.state::<SharedState>();
            let cfg = state.config.lock().unwrap().clone();
            let preview_active = *state.preview_active.lock().unwrap();

            let track_id = format!("{}|{}", media.title.trim(), media.artist.trim());
            let track_changed = media.has_session && track_id != last_emitted_track;

            if track_changed {
                // Clear animated video loop on track switch, but keep the previous static cover
                // smoothly until the new cover arrives (zero placeholder flash!).
                *state.current_animated_art.lock().unwrap() = None;
                let _ = app.emit("animated-art-updated", Option::<String>::None);
            }

            if let Some(pal) = media.palette.clone() {
                *state.current_palette.lock().unwrap() = pal.clone();
                let _ = app.emit("palette-updated", &pal);
            } else if !track_changed {
                media.palette = Some(state.current_palette.lock().unwrap().clone());
            }

            if let Some(art_url) = poll_res.album_art_data_url {
                *state.current_album_art.lock().unwrap() = Some(art_url.clone());
                let _ = app.emit("album-art-updated", Some(art_url));
            }

            // On track change, race BetterLyrics animated MP4 artwork + iTunes/Deezer hi-res cover concurrently
            if track_changed {
                let app_art = app.clone();
                let title_art = media.title.clone();
                let artist_art = media.artist.clone();
                let album_art = media.album.clone();
                let dur_art = media.duration_ms;
                let expected_art_id = track_id.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(anim) =
                        fetch_track_artwork_fast(&title_art, &artist_art, &album_art, dur_art).await
                    {
                        let st = app_art.state::<SharedState>();
                        let cur = st.current_media.lock().unwrap();
                        let cur_id = format!("{}|{}", cur.title.trim(), cur.artist.trim());
                        drop(cur);
                        if cur_id == expected_art_id {
                            if let Some(s_url) = anim.static_data_url {
                                *st.current_album_art.lock().unwrap() = Some(s_url.clone());
                                let _ = app_art.emit("album-art-updated", Some(s_url));
                            }
                            if let Some(pal) = anim.palette {
                                *st.current_palette.lock().unwrap() = pal.clone();
                                let _ = app_art.emit("palette-updated", &pal);
                            }
                            if let Some(v_url) = anim.video_url {
                                *st.current_animated_art.lock().unwrap() = Some(v_url.clone());
                                let _ = app_art.emit("animated-art-updated", Some(v_url));
                            }
                        }
                    }
                });
            } else if poll_res.album_art_min_dim > 0 && poll_res.album_art_min_dim < 500 {
                let app_art = app.clone();
                let title_art = media.title.clone();
                let artist_art = media.artist.clone();
                let expected_art_id = track_id.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some((hi_url, hi_pal)) = fetch_hires_album_art(&title_art, &artist_art).await {
                        let st = app_art.state::<SharedState>();
                        let cur = st.current_media.lock().unwrap();
                        let cur_id = format!("{}|{}", cur.title.trim(), cur.artist.trim());
                        drop(cur);
                        if cur_id == expected_art_id {
                            *st.current_album_art.lock().unwrap() = Some(hi_url.clone());
                            *st.current_palette.lock().unwrap() = hi_pal.clone();
                            let _ = app_art.emit("album-art-updated", Some(hi_url));
                            let _ = app_art.emit("palette-updated", &hi_pal);
                        }
                    }
                });
            }

            *state.current_media.lock().unwrap() = media.clone();
            let _ = app.emit("media-tick", &media);

            if track_changed {
                last_emitted_track = track_id.clone();
                let _ = app.emit("track-changed", &media);

                let app_clone = app.clone();
                let title = media.title.clone();
                let artist = media.artist.clone();
                let album = media.album.clone();
                let dur = media.duration_ms;
                let expected_id = track_id.clone();
                tauri::async_runtime::spawn(async move {
                    let fetched = fetch_lyrics(&title, &artist, &album, dur, false).await;
                    let st = app_clone.state::<SharedState>();
                    let cur = st.current_media.lock().unwrap();
                    let cur_id = format!("{}|{}", cur.title.trim(), cur.artist.trim());
                    drop(cur);
                    if cur_id == expected_id {
                        *st.current_lyrics.lock().unwrap() = fetched.clone();
                        let _ = app_clone.emit("lyrics-loaded", &fetched);
                    }
                });
            }

            let now = now_epoch_ms();
            if media.has_session {
                last_session_seen_ms = Some(now);
            }
            if track_changed {
                last_track_switch_ms = Some(now);
                paused_since_ms = None;
            }
            if media.is_playing {
                paused_since_ms = None;
            } else if last_playing {
                paused_since_ms = Some(now);
            }
            last_playing = media.is_playing;

            let in_skip_grace = last_session_seen_ms
                .map(|t| now.saturating_sub(t) < 2500)
                .unwrap_or(false)
                || last_track_switch_ms
                    .map(|t| now.saturating_sub(t) < 1800)
                    .unwrap_or(false);
            let effective_has_session = media.has_session || in_skip_grace;
            let is_fullscreen = *state.is_fullscreen.lock().unwrap();

            let fade_delay_ms = cfg.pause_fade_delay_secs * 1000;
            let should_be_visible = preview_active
                || (cfg.enabled
                    && effective_has_session
                    && (media.is_playing
                        || is_fullscreen
                        || in_skip_grace
                        || paused_since_ms
                            .map(|t| now.saturating_sub(t) < fade_delay_ms)
                            .unwrap_or(false)));

            *state.is_wallpaper_visible.lock().unwrap() = should_be_visible;

            if let Some(wp) = app.get_webview_window("wallpaper") {
                if should_be_visible && !window_shown {
                    window_shown = true;
                    visibility_gen.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    if is_fullscreen {
                        wallpaper::set_fullscreen(
                            &wp,
                            cfg.target_monitor,
                            true,
                            cfg.attach_to_desktop,
                        );
                    } else {
                        wallpaper::keep_bottom(&wp, cfg.target_monitor, cfg.attach_to_desktop);
                    }
                    wallpaper::set_visible(&wp, true);
                    let _ = wp.emit("visibility-change", true);
                } else if !should_be_visible && window_shown {
                    window_shown = false;
                    let hide_gen =
                        visibility_gen.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
                    let gen_check = visibility_gen.clone();
                    let app_check = app.clone();
                    let _ = wp.emit("visibility-change", false);
                    let wp_hide = wp.clone();
                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(Duration::from_millis(850)).await;
                        if gen_check.load(std::sync::atomic::Ordering::SeqCst) == hide_gen
                            && !*app_check.state::<SharedState>().is_wallpaper_visible.lock().unwrap()
                        {
                            wallpaper::set_visible(&wp_hide, false);
                        }
                    });
                }
            }

            // Poll fast only briefly after a track switch while waiting for delayed SMTC art,
            // then back off based on playback/session state to minimize idle CPU.
            let awaiting_new_art = media.has_session
                && !has_art_for_track
                && now_epoch_ms().saturating_sub(track_switched_at_ms) < 3000;
            let sleep_ms = if awaiting_new_art {
                140
            } else if media.is_playing {
                280
            } else if media.has_session {
                650
            } else {
                1200
            };
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_millis(sleep_ms)) => {}
                _ = media_wake.notified() => {}
            }
        }
    });
}

fn spawn_pill_hover_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut expanded = false;
        let mut leave_ticks = 0u32;
        // Bumped every time the pill opens, so a delayed click-through from a previous
        // close never disables clicks while the pill is open again.
        let hover_gen = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
        let mut last_cursor: Option<(i32, i32)> = None;
        let mut cached_monitor: Option<MonitorInfo> = None;
        let mut cached_scale: f64 = 1.0;
        let mut refresh_tick: u32 = 0;

        loop {
            let cur_pt = wallpaper::get_cursor_pos();
            let cursor_moved = cur_pt != last_cursor;

            // When collapsed and the cursor hasn't moved, skip monitor enumeration,
            // config lock, and WebView DPI queries entirely.
            if !expanded && !cursor_moved {
                tokio::time::sleep(Duration::from_millis(200)).await;
                continue;
            }
            last_cursor = cur_pt;

            // Refresh monitor & scale when expanded, on first run, or every ~12 active ticks
            if expanded || cached_monitor.is_none() || refresh_tick >= 12 {
                refresh_tick = 0;
                let target_monitor = {
                    let st = app.state::<SharedState>();
                    let cfg = st.config.lock().unwrap();
                    cfg.target_monitor
                };
                cached_monitor = wallpaper::get_target_monitor(target_monitor);
                cached_scale = app
                    .get_webview_window("pill")
                    .and_then(|p| p.scale_factor().ok())
                    .unwrap_or(1.0);
            } else {
                refresh_tick += 1;
            }

            let zone = match (cur_pt, cached_monitor.as_ref()) {
                (Some(pt), Some(mon)) => {
                    wallpaper::check_pill_zone(mon, pt, expanded, cached_scale)
                }
                _ => wallpaper::PillZoneCheck {
                    inside: false,
                    near_top: false,
                },
            };

            if zone.inside {
                leave_ticks = 0;
                if !expanded {
                    expanded = true;
                    hover_gen.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    if let Some(pill) = app.get_webview_window("pill") {
                        wallpaper::set_click_through(&pill, false);
                        let _ = pill.emit("pill-hover", true);
                    }
                }
            } else if expanded {
                leave_ticks += 1;
                if leave_ticks >= 9 {
                    // ~360ms grace before tucking back up, so small cursor dips never cancel a click
                    expanded = false;
                    leave_ticks = 0;
                    if let Some(pill) = app.get_webview_window("pill") {
                        let _ = pill.emit("pill-hover", false);
                        // Enable click-through only after the hide event, on a tiny delay,
                        // so a click near the edge is never swallowed by a closing window.
                        let pill_ct = pill.clone();
                        let gen_at_close = hover_gen.load(std::sync::atomic::Ordering::SeqCst);
                        let gen_watch = hover_gen.clone();
                        tauri::async_runtime::spawn(async move {
                            tokio::time::sleep(Duration::from_millis(120)).await;
                            if gen_watch.load(std::sync::atomic::Ordering::SeqCst) == gen_at_close {
                                wallpaper::set_click_through(&pill_ct, true);
                            }
                        });
                    }
                }
            }

            let sleep_ms = if expanded || zone.near_top { 40 } else { 120 };
            tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    });
}

#[cfg(windows)]
struct SingleInstanceGuard(windows::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

#[cfg(windows)]
fn acquire_single_instance() -> Option<SingleInstanceGuard> {
    use windows::core::w;
    use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONINFORMATION, MB_OK};

    unsafe {
        let Ok(handle) = CreateMutexW(None, false, w!("Local\\FisheyeLyricsWallpaper_SingleInstance_v1")) else {
            return None;
        };
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let _ = windows::Win32::Foundation::CloseHandle(handle);
            let _ = MessageBoxW(
                None,
                w!("Ficheye Lyrics is already running in the background.\n\nCheck your system tray icon or hover the top center edge of your screen."),
                w!("Ficheye Lyrics"),
                MB_OK | MB_ICONINFORMATION,
            );
            return None;
        }
        Some(SingleInstanceGuard(handle))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    let _instance_guard = match acquire_single_instance() {
        Some(g) => g,
        None => return,
    };

    let initial_cfg = load_config();
    let attach_on_start = initial_cfg.attach_to_desktop;
    let initial_monitor = initial_cfg.target_monitor;
    let media_wake = Arc::new(Notify::new());
    let media_wake_loop = media_wake.clone();

    tauri::Builder::default()
        .manage(SharedState {
            config: Mutex::new(initial_cfg),
            current_media: Mutex::new(MediaSnapshot::default()),
            current_lyrics: Mutex::new(SyncedLyrics::empty("none", false)),
            current_palette: Mutex::new(AlbumPalette::default()),
            current_album_art: Mutex::new(None),
            current_animated_art: Mutex::new(None),
            preview_active: Mutex::new(false),
            is_fullscreen: Mutex::new(false),
            is_wallpaper_visible: Mutex::new(false),
            media_wake,
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            list_monitors,
            update_config,
            get_current_media,
            get_current_lyrics,
            get_current_palette,
            get_current_album_art,
            get_current_animated_art,
            get_wallpaper_visible,
            set_preview_active,
            import_local_lyrics,
            reload_lyrics,
            media_control,
            get_fullscreen,
            toggle_fullscreen,
            open_settings_window,
        ])
        .on_window_event(|window, event| {
            if window.label() == "settings" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let _ = tray::setup_tray(&handle);

            if let Some(wp) = app.get_webview_window("wallpaper") {
                if attach_on_start {
                    if let Err(err) = wallpaper::attach(&wp, initial_monitor) {
                        eprintln!("Wallpaper attach warning: {err}");
                    }
                } else {
                    wallpaper::reposition(&wp, initial_monitor, false);
                }
                wallpaper::set_visible(&wp, false);
            }

            if let Some(pill) = app.get_webview_window("pill") {
                wallpaper::position_pill(&pill, initial_monitor);
            }

            spawn_media_loop(handle.clone(), media_wake_loop);
            spawn_pill_hover_loop(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Ficheye Lyrics Wallpaper");
}
