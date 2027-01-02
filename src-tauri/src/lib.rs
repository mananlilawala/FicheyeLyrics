mod config;
mod http_utils;
mod loops;
mod lyrics;
mod media_watcher;
mod palette;
mod tray;
mod wallpaper;

use config::{load_config, save_config, AppConfig};
use loops::{spawn_media_loop, spawn_pill_hover_loop};
use lyrics::{fetch_lyrics, parse_local_file_content, SyncedLyrics};
use media_watcher::{send_media_command, MediaSnapshot};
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
    pub verified_song_track: Mutex<Option<String>>,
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
            verified_song_track: Mutex::new(None),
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
