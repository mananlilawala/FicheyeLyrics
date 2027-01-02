use crate::config::AppConfig;
use crate::lyrics::fetch_lyrics;
use crate::media_watcher::{
    fetch_hires_album_art, fetch_track_artwork_fast, now_epoch_ms, read_current_media,
    MediaPollResult, MediaSnapshot,
};
use crate::wallpaper::{self, MonitorInfo};
use crate::SharedState;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

struct MediaLoopState {
    last_art_track_key: String,
    has_art_for_track: bool,
    last_thumb_hash: u64,
    prev_track_thumb_hash: u64,
    track_switched_at_ms: u64,
    last_emitted_track: String,
    last_playing: bool,
    paused_since_ms: Option<u64>,
    last_session_seen_ms: Option<u64>,
    last_track_switch_ms: Option<u64>,
    window_shown: bool,
    visibility_gen: Arc<AtomicU64>,
}

impl MediaLoopState {
    fn new() -> Self {
        Self {
            last_art_track_key: String::new(),
            has_art_for_track: false,
            last_thumb_hash: 0,
            prev_track_thumb_hash: 0,
            track_switched_at_ms: 0,
            last_emitted_track: String::new(),
            last_playing: false,
            paused_since_ms: None,
            last_session_seen_ms: None,
            last_track_switch_ms: None,
            window_shown: false,
            visibility_gen: Arc::new(AtomicU64::new(0)),
        }
    }
}

async fn poll_media_snapshot(loop_state: &mut MediaLoopState) -> Option<MediaPollResult> {
    let mut key_copy = loop_state.last_art_track_key.clone();
    let mut has_art_copy = loop_state.has_art_for_track;
    let mut hash_copy = loop_state.last_thumb_hash;
    let mut prev_hash_copy = loop_state.prev_track_thumb_hash;
    let mut switch_ms_copy = loop_state.track_switched_at_ms;

    let poll = tokio::task::spawn_blocking(move || {
        let res = read_current_media(
            &mut key_copy,
            &mut has_art_copy,
            &mut hash_copy,
            &mut prev_hash_copy,
            &mut switch_ms_copy,
        );
        (
            res,
            key_copy,
            has_art_copy,
            hash_copy,
            prev_hash_copy,
            switch_ms_copy,
        )
    })
    .await
    .ok()?;

    let (poll_res, new_key, new_has_art, new_hash, new_prev_hash, new_switch_ms) = poll;
    loop_state.last_art_track_key = new_key;
    loop_state.has_art_for_track = new_has_art;
    loop_state.last_thumb_hash = new_hash;
    loop_state.prev_track_thumb_hash = new_prev_hash;
    loop_state.track_switched_at_ms = new_switch_ms;
    Some(poll_res)
}

fn spawn_track_art_fetch(
    app: &AppHandle,
    media: &MediaSnapshot,
    track_id: &str,
    min_dim: u32,
    track_changed: bool,
) {
    if track_changed {
        let app_art = app.clone();
        let title_art = media.title.clone();
        let artist_art = media.artist.clone();
        let album_art = media.album.clone();
        let dur_art = media.duration_ms;
        let expected_art_id = track_id.to_string();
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
    } else if min_dim > 0 && min_dim < 500 {
        let app_art = app.clone();
        let title_art = media.title.clone();
        let artist_art = media.artist.clone();
        let expected_art_id = track_id.to_string();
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
}

fn spawn_track_lyrics_fetch(
    app: &AppHandle,
    media: &MediaSnapshot,
    track_id: &str,
    media_wake: &Arc<Notify>,
) {
    let app_clone = app.clone();
    let wake_clone = media_wake.clone();
    let title = media.title.clone();
    let artist = media.artist.clone();
    let album = media.album.clone();
    let dur = media.duration_ms;
    let needs_verify = media.requires_lyrics_verification;
    let expected_id = track_id.to_string();
    tauri::async_runtime::spawn(async move {
        let fetched = fetch_lyrics(&title, &artist, &album, dur, false).await;
        let st = app_clone.state::<SharedState>();
        let cur = st.current_media.lock().unwrap();
        let cur_id = format!("{}|{}", cur.title.trim(), cur.artist.trim());
        drop(cur);
        if cur_id == expected_id {
            if needs_verify {
                let has_lyrics = !fetched.lines.is_empty() && fetched.source != "none";
                *st.verified_song_track.lock().unwrap() = if has_lyrics {
                    Some(expected_id.clone())
                } else {
                    None
                };
                wake_clone.notify_one();
            }
            *st.current_lyrics.lock().unwrap() = fetched.clone();
            let _ = app_clone.emit("lyrics-loaded", &fetched);
        }
    });
}

fn compute_should_be_visible(
    loop_state: &mut MediaLoopState,
    media: &MediaSnapshot,
    track_id: &str,
    verified_song_track: Option<&str>,
    cfg: &AppConfig,
    preview_active: bool,
    is_fullscreen: bool,
    track_changed: bool,
) -> bool {
    let song_verified = !media.requires_lyrics_verification
        || verified_song_track == Some(track_id);
    let session_active = media.has_session && song_verified;

    let now = now_epoch_ms();
    if session_active {
        loop_state.last_session_seen_ms = Some(now);
    }
    if track_changed && song_verified {
        loop_state.last_track_switch_ms = Some(now);
        loop_state.paused_since_ms = None;
    }
    if media.is_playing && song_verified {
        loop_state.paused_since_ms = None;
    } else if loop_state.last_playing {
        loop_state.paused_since_ms = Some(now);
    }
    loop_state.last_playing = media.is_playing && song_verified;

    let in_skip_grace = loop_state
        .last_session_seen_ms
        .map(|t| now.saturating_sub(t) < 2500)
        .unwrap_or(false)
        || loop_state
            .last_track_switch_ms
            .map(|t| now.saturating_sub(t) < 1800)
            .unwrap_or(false);
    let effective_has_session = session_active || in_skip_grace;
    let fade_delay_ms = cfg.pause_fade_delay_secs * 1000;

    preview_active
        || (cfg.enabled
            && effective_has_session
            && ((media.is_playing && song_verified)
                || is_fullscreen
                || in_skip_grace
                || loop_state
                    .paused_since_ms
                    .map(|t| now.saturating_sub(t) < fade_delay_ms)
                    .unwrap_or(false)))
}

fn update_wallpaper_visibility(
    app: &AppHandle,
    cfg: &AppConfig,
    loop_state: &mut MediaLoopState,
    should_be_visible: bool,
    is_fullscreen: bool,
) {
    let Some(wp) = app.get_webview_window("wallpaper") else {
        return;
    };
    if should_be_visible && !loop_state.window_shown {
        loop_state.window_shown = true;
        loop_state.visibility_gen.fetch_add(1, Ordering::SeqCst);
        if is_fullscreen {
            wallpaper::set_fullscreen(&wp, cfg.target_monitor, true, cfg.attach_to_desktop);
        } else {
            wallpaper::keep_bottom(&wp, cfg.target_monitor, cfg.attach_to_desktop);
        }
        wallpaper::set_visible(&wp, true);
        let _ = wp.emit("visibility-change", true);
    } else if !should_be_visible && loop_state.window_shown {
        loop_state.window_shown = false;
        let hide_gen = loop_state.visibility_gen.fetch_add(1, Ordering::SeqCst) + 1;
        let gen_check = loop_state.visibility_gen.clone();
        let app_check = app.clone();
        let _ = wp.emit("visibility-change", false);
        let wp_hide = wp.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(850)).await;
            if gen_check.load(Ordering::SeqCst) == hide_gen
                && !*app_check
                    .state::<SharedState>()
                    .is_wallpaper_visible
                    .lock()
                    .unwrap()
            {
                wallpaper::set_visible(&wp_hide, false);
            }
        });
    }
}

fn compute_media_sleep_ms(
    media: &MediaSnapshot,
    has_art_for_track: bool,
    track_switched_at_ms: u64,
) -> u64 {
    let awaiting_new_art = media.has_session
        && !has_art_for_track
        && now_epoch_ms().saturating_sub(track_switched_at_ms) < 3000;
    if awaiting_new_art {
        140
    } else if media.is_playing {
        280
    } else if media.has_session {
        650
    } else {
        1200
    }
}

pub fn spawn_media_loop(app: AppHandle, media_wake: Arc<Notify>) {
    tauri::async_runtime::spawn(async move {
        let mut loop_state = MediaLoopState::new();

        loop {
            let Some(poll_res) = poll_media_snapshot(&mut loop_state).await else {
                tokio::time::sleep(Duration::from_millis(500)).await;
                continue;
            };
            let mut media = poll_res.snapshot;

            let state = app.state::<SharedState>();
            let cfg = state.config.lock().unwrap().clone();
            let preview_active = *state.preview_active.lock().unwrap();
            let is_fullscreen = *state.is_fullscreen.lock().unwrap();

            let track_id = format!("{}|{}", media.title.trim(), media.artist.trim());
            let track_changed = media.has_session && track_id != loop_state.last_emitted_track;

            if track_changed {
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

            spawn_track_art_fetch(
                &app,
                &media,
                &track_id,
                poll_res.album_art_min_dim,
                track_changed,
            );

            *state.current_media.lock().unwrap() = media.clone();
            let _ = app.emit("media-tick", &media);

            if track_changed {
                loop_state.last_emitted_track = track_id.clone();
                if media.requires_lyrics_verification {
                    *state.verified_song_track.lock().unwrap() = None;
                }
                let _ = app.emit("track-changed", &media);
                spawn_track_lyrics_fetch(&app, &media, &track_id, &media_wake);
            }

            let verified_track = state.verified_song_track.lock().unwrap().clone();
            let should_be_visible = compute_should_be_visible(
                &mut loop_state,
                &media,
                &track_id,
                verified_track.as_deref(),
                &cfg,
                preview_active,
                is_fullscreen,
                track_changed,
            );
            *state.is_wallpaper_visible.lock().unwrap() = should_be_visible;
            update_wallpaper_visibility(&app, &cfg, &mut loop_state, should_be_visible, is_fullscreen);

            let sleep_ms = compute_media_sleep_ms(
                &media,
                loop_state.has_art_for_track,
                loop_state.track_switched_at_ms,
            );
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_millis(sleep_ms)) => {}
                _ = media_wake.notified() => {}
            }
        }
    });
}

pub fn spawn_pill_hover_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut expanded = false;
        let mut enter_ticks = 0u32;
        let mut leave_ticks = 0u32;
        let mut last_cursor: Option<(i32, i32)> = None;
        let mut cached_monitor: Option<MonitorInfo> = None;
        let mut cached_scale: f64 = 1.0;
        let mut refresh_tick: u32 = 0;

        loop {
            let cur_pt = wallpaper::get_cursor_pos();
            let cursor_moved = cur_pt != last_cursor;

            if !expanded && enter_ticks == 0 && !cursor_moved {
                tokio::time::sleep(Duration::from_millis(200)).await;
                continue;
            }
            last_cursor = cur_pt;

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
                    // Require a brief ~160ms dwell on the top-center nub so quick tab clicks pass through
                    enter_ticks += 1;
                    if enter_ticks >= 4 {
                        expanded = true;
                        enter_ticks = 0;
                        if let Some(pill) = app.get_webview_window("pill") {
                            wallpaper::set_click_through(&pill, false);
                            let _ = pill.emit("pill-hover", true);
                        }
                    }
                }
            } else {
                enter_ticks = 0;
                if expanded {
                    leave_ticks += 1;
                    if leave_ticks >= 2 {
                        expanded = false;
                        leave_ticks = 0;
                        if let Some(pill) = app.get_webview_window("pill") {
                            // Restore click-through immediately so tabs/address bar underneath work at once
                            wallpaper::set_click_through(&pill, true);
                            let _ = pill.emit("pill-hover", false);
                        }
                    }
                }
            }

            let sleep_ms = if expanded || enter_ticks > 0 || zone.near_top {
                40
            } else {
                120
            };
            tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    });
}
