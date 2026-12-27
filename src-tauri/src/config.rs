use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub enabled: bool,
    pub mode: String,              // "better_lyrics" | "fisheye_visual" | "fisheye"
    pub animation_style: String,   // "auto_mix" | "fisheye_visual" | "fisheye" | "slant" | "elastic" | "stomp" | "recoil" | "glide" | "ship" | "flex"
    pub layout: String,            // "split" | "centered"
    pub target_monitor: Option<usize>,
    pub show_album_card: bool,
    pub use_album_art_bg: bool,
    pub bg_blur_strength: f32,     // 0.0 .. 1.0
    pub warp_intensity: f32,       // 0.0 .. 1.0 (Kawarp fluid domain warp)
    pub animation_speed: f32,      // 0.2 .. 2.5 (fluid background speed)
    pub color_preset: String,      // "gold", "violet", "magenta", ...
    pub color_highlight: String,   // active focal word hex
    pub color_lyrics: String,      // secondary / main lyric hex
    pub color_surrounding: String, // small surrounding words hex
    pub glow_mode: String,         // "soft_haze" | "clear_flow" | "edge_light"
    pub use_album_colors: bool,
    pub font_family: String,
    pub font_weight: u32,          // 400 .. 900
    pub italic_mode: String,       // "alternating" | "italic" | "upright"
    pub distortion_strength: f32,  // 0.0 .. 1.0
    pub distortion_radius: f32,    // 0.35 .. 1.6
    pub text_scale: f32,           // 0.65 .. 1.35
    pub text_width: f32,           // 0.55 .. 1.15
    pub supporting_scale: f32,     // 0.6 .. 1.4
    pub transition_speed: f32,     // 0.5 .. 2.0
    pub blur_intensity: f32,       // 0.0 .. 1.0 (low by default for crisp moving text)
    pub sync_offset_ms: i32,       // -1000 .. +1000 ms fine lyric timing offset
    pub bg_brightness: f32,        // 0.3 .. 1.4
    pub glow_intensity: f32,       // 0.0 .. 1.5
    pub grain_strength: f32,       // 0.0 .. 0.25
    pub particle_intensity: f32,   // 0.0 .. 1.0
    pub target_fps: u32,           // 30 or 60
    pub pause_fade_delay_secs: u64,
    pub attach_to_desktop: bool,   // true = WorkerW wallpaper behind icons
    pub show_track_badge: bool,
    pub show_doodle_icons: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            mode: "fisheye_visual".to_string(),
            animation_style: "fisheye_visual".to_string(),
            layout: "split".to_string(),
            target_monitor: Some(0),
            show_album_card: true,
            use_album_art_bg: true,
            bg_blur_strength: 0.78,
            warp_intensity: 0.42,
            animation_speed: 1.0,
            color_preset: "gold".to_string(),
            color_highlight: "#F5EFC4".to_string(),
            color_lyrics: "#D8B442".to_string(),
            color_surrounding: "#BC9834".to_string(),
            glow_mode: "clear_flow".to_string(),
            use_album_colors: true,
            font_family: "Instrument Serif".to_string(),
            font_weight: 700,
            italic_mode: "upright".to_string(),
            distortion_strength: 0.62,
            distortion_radius: 0.72,
            text_scale: 1.0,
            text_width: 0.88,
            supporting_scale: 1.0,
            transition_speed: 1.15,
            blur_intensity: 0.0,
            sync_offset_ms: 0,
            bg_brightness: 1.0,
            glow_intensity: 0.92,
            grain_strength: 0.04,
            particle_intensity: 0.16,
            target_fps: 60,
            pause_fade_delay_secs: 4,
            attach_to_desktop: true,
            show_track_badge: false,
            show_doodle_icons: true,
        }
    }
}

pub fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("fisheye-lyrics-wallpaper").join("config.json")
}

pub fn cache_dir() -> PathBuf {
    let base = dirs::cache_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("fisheye-lyrics-wallpaper").join("lyrics")
}

pub fn load_config() -> AppConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&raw) {
            return cfg;
        }
    }
    let cfg = AppConfig::default();
    let _ = save_config(&cfg);
    cfg
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())
}
