use crate::palette::{extract_palette, AlbumPalette};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use image::codecs::jpeg::JpegEncoder;
use image::ImageFormat;
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::sync::{Mutex, OnceLock};

fn http_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(crate::http_utils::APP_USER_AGENT)
            .connect_timeout(std::time::Duration::from_secs(2))
            .timeout(std::time::Duration::from_secs(6))
            .pool_max_idle_per_host(6)
            .build()
            .expect("reqwest client build")
    })
}

fn fnv1a_hash(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    // Sample up to 4KB evenly for sub-microsecond hashing of cover art
    let step = (bytes.len() / 2048).max(1);
    for &b in bytes.iter().step_by(step) {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h ^ (bytes.len() as u64)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSnapshot {
    pub has_session: bool,
    pub is_playing: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub updated_at_epoch_ms: u64,
    pub source_app: String,
    pub palette: Option<AlbumPalette>,
    pub requires_lyrics_verification: bool,
}

pub struct MediaPollResult {
    pub snapshot: MediaSnapshot,
    pub album_art_data_url: Option<String>,
    pub album_art_min_dim: u32,
}

impl Default for MediaSnapshot {
    fn default() -> Self {
        Self {
            has_session: false,
            is_playing: false,
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            position_ms: 0,
            duration_ms: 0,
            updated_at_epoch_ms: now_epoch_ms(),
            source_app: String::new(),
            palette: None,
            requires_lyrics_verification: false,
        }
    }
}

pub fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Encodes album art cleanly up to 640px (fast Triangle resize + JPEG 88)
/// for instant IPC transfer and low WebView2 memory usage.
fn encode_album_art_data_url(bytes: &[u8]) -> Option<(String, u32)> {
    let mut img = crate::http_utils::decode_image_bounded(bytes)?;
    let (w, h) = (img.width(), img.height());
    // Center-crop landscape thumbnails (e.g. 16:9 YouTube SMTC thumbnails) to square so
    // they fill the square cover card without stretched edges or black letterbox bars.
    if w > h.saturating_mul(11) / 10 {
        let side = h;
        let x = (w - side) / 2;
        img = img.crop_imm(x, 0, side, side);
    }
    let (w, h) = (img.width(), img.height());
    let min_dim = w.min(h);
    let prepared = if w > 640 || h > 640 {
        img.resize(640, 640, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let mut out = Cursor::new(Vec::new());
    if min_dim <= 400 {
        prepared.write_to(&mut out, ImageFormat::Png).ok()?;
        let encoded = B64.encode(out.into_inner());
        Some((format!("data:image/png;base64,{encoded}"), min_dim))
    } else {
        let mut encoder = JpegEncoder::new_with_quality(&mut out, 88);
        encoder.encode_image(&prepared.to_rgb8()).ok()?;
        let encoded = B64.encode(out.into_inner());
        Some((format!("data:image/jpeg;base64,{encoded}"), min_dim))
    }
}

#[derive(Debug, Deserialize)]
struct ItunesResp {
    results: Vec<ItunesItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesItem {
    artwork_url100: Option<String>,
    track_name: Option<String>,
    artist_name: Option<String>,
}

fn strip_track_noise(input: &str) -> String {
    let mut s = input.trim().to_string();
    for (open, close) in [('(', ')'), ('[', ']')] {
        while let Some(start) = s.find(open) {
            if let Some(rel_end) = s[start + 1..].find(close) {
                let inside = s[start + 1..start + 1 + rel_end].to_lowercase();
                if inside.contains("feat")
                    || inside.contains("ft.")
                    || inside.contains("official")
                    || inside.contains("lyric")
                    || inside.contains("audio")
                    || inside.contains("video")
                    || inside.contains("remaster")
                    || inside.contains("version")
                    || inside.contains("edit")
                    || inside.contains("explicit")
                    || inside.contains("color coded")
                    || !inside.is_ascii()
                {
                    s.replace_range(start..=start + 1 + rel_end, " ");
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }
    for suffix in [
        "official lyric video",
        "official audio",
        "lyric video",
        "color coded lyrics",
        "full audio",
        "lyrics",
        "audio",
    ] {
        let lower = s.to_lowercase();
        if let Some(idx) = lower.rfind(suffix) {
            if idx + suffix.len() == lower.len()
                || lower[idx + suffix.len()..].trim().is_empty()
            {
                s.truncate(idx);
            }
        }
    }
    s.trim_matches(|c: char| c == '-' || c == '|' || c == '/' || c.is_whitespace())
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn clean_artist_channel(artist: &str) -> String {
    let mut a = strip_track_noise(artist);
    for suffix in [" - topic", " topic", " official channel", " official", " vevo", "vevo"] {
        let lower = a.to_lowercase();
        if lower.ends_with(suffix) && a.len() > suffix.len() {
            a.truncate(a.len() - suffix.len());
            break;
        }
    }
    a.trim().to_string()
}

fn normalize_track_query(title: &str, artist: &str) -> (String, String) {
    let mut clean_title = strip_track_noise(title);
    let mut clean_artist = clean_artist_channel(artist);

    // Handle YouTube quoted title patterns: e.g. `NewJeans 'Super Shy'`
    if let Some(q1) = clean_title.find('\'').or_else(|| clean_title.find('"')) {
        let quote = clean_title.as_bytes()[q1] as char;
        if let Some(rel_q2) = clean_title[q1 + 1..].find(quote) {
            let quoted = clean_title[q1 + 1..q1 + 1 + rel_q2].trim().to_string();
            let prefix = clean_title[..q1].trim().to_string();
            if quoted.len() >= 2 {
                clean_title = quoted;
                if !prefix.is_empty()
                    && (clean_artist.is_empty()
                        || clean_artist.to_lowercase().contains("labels")
                        || clean_artist.to_lowercase().contains("1thek")
                        || !clean_artist.to_lowercase().contains(&prefix.to_lowercase()))
                {
                    clean_artist = prefix;
                }
            }
        }
    }

    // Handle YouTube `Artist - Track` titles
    if let Some((left_s, right_s)) = clean_title
        .split_once(" - ")
        .or_else(|| clean_title.split_once(" — "))
        .or_else(|| clean_title.split_once(" – "))
        .map(|(l, r)| (l.trim().to_string(), r.trim().to_string()))
    {
        if !left_s.is_empty() && !right_s.is_empty() {
            clean_title = right_s;
            if clean_artist.is_empty()
                || clean_artist.to_lowercase().contains("labels")
                || clean_artist.to_lowercase().contains("1thek")
                || clean_artist
                    .to_lowercase()
                    .replace(' ', "")
                    .contains(&left_s.to_lowercase().replace(' ', ""))
            {
                clean_artist = left_s;
            }
        }
    }

    (clean_title, clean_artist)
}

#[derive(Debug, Deserialize)]
struct DeezerResp {
    data: Vec<DeezerItem>,
}

#[derive(Debug, Deserialize)]
struct DeezerItem {
    title: Option<String>,
    artist: Option<DeezerArtist>,
    album: Option<DeezerAlbum>,
}

#[derive(Debug, Deserialize)]
struct DeezerArtist {
    name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DeezerAlbum {
    cover_xl: Option<String>,
    cover_big: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BetterArtworkResp {
    #[serde(rename = "static")]
    static_url: Option<String>,
    video_url: Option<String>,
}

#[derive(Clone)]
pub struct AnimatedArtworkResult {
    pub static_data_url: Option<String>,
    pub palette: Option<AlbumPalette>,
    pub video_url: Option<String>,
}

fn artwork_cache() -> &'static Mutex<Vec<(String, AnimatedArtworkResult)>> {
    static CACHE: OnceLock<Mutex<Vec<(String, AnimatedArtworkResult)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(Vec::new()))
}

fn cache_get(key: &str) -> Option<AnimatedArtworkResult> {
    let guard = artwork_cache().lock().ok()?;
    guard.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone())
}

fn cache_put(key: String, val: AnimatedArtworkResult) {
    if let Ok(mut guard) = artwork_cache().lock() {
        guard.retain(|(k, _)| k != &key);
        if guard.len() >= 20 {
            guard.remove(0);
        }
        guard.push((key, val));
    }
}

/// Races BetterLyrics animated artwork + iTunes/Deezer hi-res artwork concurrently
/// with an in-memory LRU cache so track skips resolve in milliseconds.
pub async fn fetch_track_artwork_fast(
    title: &str,
    artist: &str,
    album: &str,
    duration_ms: u64,
) -> Option<AnimatedArtworkResult> {
    let (clean_title, clean_artist) = normalize_track_query(title, artist);
    if clean_title.is_empty() {
        return None;
    }
    let cache_key = format!("{}|{}", clean_title.to_lowercase(), clean_artist.to_lowercase());
    if let Some(hit) = cache_get(&cache_key) {
        return Some(hit);
    }

    let (anim_res, hires_res) = tokio::join!(
        fetch_animated_artwork(title, artist, album, duration_ms),
        fetch_hires_album_art(title, artist)
    );

    let anim_succeeded = anim_res.is_some();
    let combined = match (anim_res, hires_res) {
        (Some(mut anim), Some((hi_url, hi_pal))) => {
            if anim.static_data_url.is_none() {
                anim.static_data_url = Some(hi_url);
            }
            if anim.palette.is_none() {
                anim.palette = Some(hi_pal);
            }
            Some(anim)
        }
        (Some(anim), None) => Some(anim),
        (None, Some((hi_url, hi_pal))) => Some(AnimatedArtworkResult {
            static_data_url: Some(hi_url),
            palette: Some(hi_pal),
            video_url: None,
        }),
        (None, None) => None,
    };

    // Only cache once artwork.boidu.dev responded so a transient timeout never suppresses animated art
    if anim_succeeded {
        if let Some(ref res) = combined {
            cache_put(cache_key, res.clone());
        }
    }
    combined
}

/// Fetches Apple Music animated square MP4 cover art + crisp static cover
/// from Better Lyrics' official artwork endpoint (`https://artwork.boidu.dev`).
pub async fn fetch_animated_artwork(
    title: &str,
    artist: &str,
    album: &str,
    duration_ms: u64,
) -> Option<AnimatedArtworkResult> {
    let (clean_title, clean_artist) = normalize_track_query(title, artist);
    if clean_title.is_empty() {
        return None;
    }
    let dur_secs = duration_ms / 1000;

    let mut url = format!(
        "https://artwork.boidu.dev/?s={}&a={}",
        urlencoding::encode(&clean_title),
        urlencoding::encode(&clean_artist)
    );
    if !album.trim().is_empty() {
        url.push_str(&format!("&al={}", urlencoding::encode(album.trim())));
    }
    if dur_secs > 0 {
        url.push_str(&format!("&d={dur_secs}"));
    }

    let client = http_client();

    let resp = client.get(&url).send().await.ok()?;
    let body = crate::http_utils::read_json_limited::<BetterArtworkResp>(
        resp,
        crate::http_utils::MAX_JSON_BYTES,
    )
    .await?;
    let video_url = body
        .video_url
        .filter(|u| u.starts_with("https://") && u.contains(".mp4"));

    let mut static_data_url = None;
    let mut palette = None;
    if let Some(s_url) = body.static_url.filter(|u| u.starts_with("https://")) {
        if let Ok(img_resp) = client.get(&s_url).send().await {
            if let Some(bytes) = crate::http_utils::read_response_limited(
                img_resp,
                crate::http_utils::MAX_IMAGE_BYTES,
            )
            .await
            {
                if !bytes.is_empty() {
                    palette = Some(extract_palette(&bytes));
                    static_data_url = encode_album_art_data_url(&bytes).map(|(u, _)| u);
                }
            }
        }
    }

    if video_url.is_none() && static_data_url.is_none() {
        return None;
    }
    Some(AnimatedArtworkResult {
        static_data_url,
        palette,
        video_url,
    })
}

async fn fetch_itunes_art(
    client: &reqwest::Client,
    query: &str,
    title_l: &str,
    artist_l: &str,
) -> Option<(String, AlbumPalette)> {
    let itunes_url = format!(
        "https://itunes.apple.com/search?term={}&entity=song&limit=6",
        urlencoding::encode(query)
    );
    let resp = client.get(&itunes_url).send().await.ok()?;
    let body = crate::http_utils::read_json_limited::<ItunesResp>(
        resp,
        crate::http_utils::MAX_JSON_BYTES,
    )
    .await?;
    let title_matches = |t: &str| {
        let tl = strip_track_noise(t).to_lowercase();
        tl == title_l || tl.contains(title_l) || title_l.contains(&tl)
    };
    let best = body
        .results
        .iter()
        .find(|item| {
            let t_ok = item.track_name.as_deref().map(title_matches).unwrap_or(false);
            let a_ok = artist_l.is_empty()
                || item
                    .artist_name
                    .as_deref()
                    .map(|a| {
                        let al = a.to_lowercase();
                        al.contains(artist_l) || artist_l.contains(&al)
                    })
                    .unwrap_or(false);
            t_ok && a_ok
        })
        .or_else(|| {
            body.results
                .iter()
                .find(|item| item.track_name.as_deref().map(title_matches).unwrap_or(false))
        })?;
    let art100 = best.artwork_url100.as_ref()?;
    let art_hi = art100.replace("100x100bb", "600x600bb");
    let img_resp = client.get(&art_hi).send().await.ok()?;
    let bytes = crate::http_utils::read_response_limited(
        img_resp,
        crate::http_utils::MAX_IMAGE_BYTES,
    )
    .await?;
    if bytes.is_empty() {
        return None;
    }
    let pal = extract_palette(&bytes);
    let (data_url, _) = encode_album_art_data_url(&bytes)?;
    Some((data_url, pal))
}

async fn fetch_deezer_art(
    client: &reqwest::Client,
    query: &str,
    title_l: &str,
    artist_l: &str,
) -> Option<(String, AlbumPalette)> {
    let deezer_url = format!(
        "https://api.deezer.com/search?q={}&limit=6",
        urlencoding::encode(query)
    );
    let resp = client.get(&deezer_url).send().await.ok()?;
    let body = crate::http_utils::read_json_limited::<DeezerResp>(
        resp,
        crate::http_utils::MAX_JSON_BYTES,
    )
    .await?;
    let title_matches = |t: &str| {
        let tl = strip_track_noise(t).to_lowercase();
        tl == title_l || tl.contains(title_l) || title_l.contains(&tl)
    };
    let best = body
        .data
        .iter()
        .find(|item| {
            let t_ok = item.title.as_deref().map(title_matches).unwrap_or(false);
            let a_ok = artist_l.is_empty()
                || item
                    .artist
                    .as_ref()
                    .and_then(|ar| ar.name.as_deref())
                    .map(|a| {
                        let al = a.to_lowercase();
                        al.contains(artist_l) || artist_l.contains(&al)
                    })
                    .unwrap_or(false);
            t_ok && a_ok
        })
        .or_else(|| {
            body.data
                .iter()
                .find(|item| item.title.as_deref().map(title_matches).unwrap_or(false))
        })?;
    let cover_url = best
        .album
        .as_ref()
        .and_then(|alb| alb.cover_xl.as_ref().or(alb.cover_big.as_ref()))?;
    let img_resp = client.get(cover_url).send().await.ok()?;
    let bytes = crate::http_utils::read_response_limited(
        img_resp,
        crate::http_utils::MAX_IMAGE_BYTES,
    )
    .await?;
    if bytes.is_empty() {
        return None;
    }
    let pal = extract_palette(&bytes);
    let (data_url, _) = encode_album_art_data_url(&bytes)?;
    Some((data_url, pal))
}

/// Upgrades Windows SMTC thumbnails to crisp 600px studio artwork, racing iTunes + Deezer concurrently.
pub async fn fetch_hires_album_art(
    title: &str,
    artist: &str,
) -> Option<(String, AlbumPalette)> {
    let (clean_title, clean_artist) = normalize_track_query(title, artist);
    if clean_title.is_empty() {
        return None;
    }
    let query = if clean_artist.is_empty() {
        clean_title.clone()
    } else {
        format!("{clean_title} {clean_artist}")
    };

    let client = http_client();
    let title_l = clean_title.to_lowercase();
    let artist_l = clean_artist.to_lowercase();

    let (it_res, dz_res) = tokio::join!(
        fetch_itunes_art(client, &query, &title_l, &artist_l),
        fetch_deezer_art(client, &query, &title_l, &artist_l)
    );
    if let Some(hit) = it_res.or(dz_res) {
        return Some(hit);
    }

    // Retry title-only query if uploader channel name polluted search terms
    if !clean_artist.is_empty() {
        let (it2, dz2) = tokio::join!(
            fetch_itunes_art(client, &clean_title, &title_l, ""),
            fetch_deezer_art(client, &clean_title, &title_l, "")
        );
        return it2.or(dz2);
    }
    None
}

/// Dispatches real Windows SMTC transport commands (`play_pause`, `next`, `prev`).
#[cfg(windows)]
pub fn send_media_command(action: &str) -> Result<(), String> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;
    let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    let session = mgr.GetCurrentSession().map_err(|e| e.to_string())?;
    match action {
        "play_pause" => {
            session
                .TryTogglePlayPauseAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        "next" => {
            session
                .TrySkipNextAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        "prev" => {
            session
                .TrySkipPreviousAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        _ => return Err(format!("Unknown media command: {action}")),
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn send_media_command(_action: &str) -> Result<(), String> {
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SessionKind {
    VerifiedMusic,
    BrowserSongCandidate,
    Rejected,
}

fn contains_token(haystack_lower: &str, token: &str) -> bool {
    haystack_lower
        .split(|c: char| !c.is_alphanumeric() && c != '/' && c != '#')
        .any(|w| w == token)
}

fn is_youtube_mv_or_non_music(title: &str, duration_ms: u64) -> bool {
    let t = title.trim().to_lowercase();
    if t.is_empty() {
        return true;
    }
    if duration_ms > 9 * 60 * 1000 || (duration_ms > 0 && duration_ms < 30_000) {
        return true;
    }

    const PHRASES: &[&str] = &[
        "music video",
        "official video",
        "official mv",
        "behind the scenes",
        "making of",
        "dance practice",
        "live performance",
        "how to",
        "full album",
        "lyric video", // wait: lyric videos ARE songs with synced timing risk, allow if user plays them? Let's NOT block lyric video!
    ];
    for phrase in &PHRASES[..PHRASES.len() - 1] {
        if t.contains(phrase) {
            return true;
        }
    }

    const TOKENS: &[&str] = &[
        "mv",
        "m/v",
        "teaser",
        "trailer",
        "reaction",
        "reacting",
        "podcast",
        "interview",
        "tutorial",
        "gameplay",
        "walkthrough",
        "playthrough",
        "unboxing",
        "review",
        "vlog",
        "highlights",
        "episode",
        "choreography",
        "fancam",
        "#shorts",
        "shorts",
        "explained",
        "compilation",
        "documentary",
    ];
    TOKENS.iter().any(|tok| contains_token(&t, tok))
}

fn classify_music_session(
    source_app: &str,
    title: &str,
    album: &str,
    duration_ms: u64,
) -> SessionKind {
    let app = source_app.trim().to_lowercase();
    let has_album = !album.trim().is_empty();

    // Dedicated music apps and YouTube Music clients/PWAs.
    const MUSIC_APPS: &[&str] = &[
        "spotify",
        "applemusic",
        "apple music",
        "itunes",
        "cider",
        "cinhimbnkkaeohfgghhklpknlkffjgod", // YouTube Music PWA
        "youtubemusic",
        "youtube music",
        "ytmusic",
        "music.youtube.com",
        "th-ch", // pear-desktop / th-ch YouTube Music
        "tidal",
        "deezer",
        "qobuz",
        "amazon music",
        "amazonmusic",
        "foobar2000",
        "musicbee",
        "aimp",
        "winamp",
        "plexamp",
        "roon",
    ];
    if MUSIC_APPS.iter().any(|k| app.contains(k)) {
        return SessionKind::VerifiedMusic;
    }

    // Regular YouTube PWA (`agimnkijcaahngcdmfeangaknmldooml` / `www.youtube.com`)
    // or generic browsers without album metadata: allow ONLY if it looks like a song
    // (no MV/non-music keywords), and verify via lyrics before showing the wallpaper.
    let is_youtube_app =
        app.contains("agimnkijcaahngcdmfeangaknmldooml") || app.contains("www.youtube.com");
    const BROWSERS: &[&str] = &[
        "chrome",
        "msedge",
        "edge",
        "firefox",
        "brave",
        "opera",
        "vivaldi",
        "arc",
        "zen",
        "waterfox",
        "chromium",
    ];
    let is_browser = BROWSERS.iter().any(|b| app.contains(b));

    if !is_youtube_app && is_browser && has_album {
        return SessionKind::VerifiedMusic;
    }

    if is_youtube_app || is_browser {
        if is_youtube_mv_or_non_music(title, duration_ms) {
            return SessionKind::Rejected;
        }
        return SessionKind::BrowserSongCandidate;
    }

    if has_album {
        SessionKind::VerifiedMusic
    } else {
        SessionKind::Rejected
    }
}

#[cfg(windows)]
pub fn read_current_media(
    last_art_track_key: &mut String,
    has_art_for_track: &mut bool,
    last_thumb_hash: &mut u64,
    prev_track_thumb_hash: &mut u64,
    track_switched_at_ms: &mut u64,
) -> MediaPollResult {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

    fn read_thumbnail_bytes(thumb_ref: &IRandomAccessStreamReference) -> Option<Vec<u8>> {
        let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > 8 * 1024 * 1024 {
            return None;
        }
        let input = stream.GetInputStreamAt(0).ok()?;
        let reader = DataReader::CreateDataReader(&input).ok()?;
        let loaded = reader.LoadAsync(size as u32).ok()?.get().ok()?;
        let mut buf = vec![0u8; loaded as usize];
        reader.ReadBytes(&mut buf).ok()?;
        Some(buf)
    }

    fn inspect_session(
        session: &GlobalSystemMediaTransportControlsSession,
    ) -> Option<(
        String,
        bool,
        String,
        String,
        String,
        Option<IRandomAccessStreamReference>,
    )> {
        let source_app = session
            .SourceAppUserModelId()
            .map(|s| s.to_string())
            .unwrap_or_default();

        let is_playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);

        let (title, artist, album, thumb_ref) =
            match session.TryGetMediaPropertiesAsync().and_then(|op| op.get()) {
                Ok(props) => (
                    props.Title().map(|s| s.to_string()).unwrap_or_default(),
                    props.Artist().map(|s| s.to_string()).unwrap_or_default(),
                    props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
                    props.Thumbnail().ok(),
                ),
                Err(_) => (String::new(), String::new(), String::new(), None),
            };

        if title.trim().is_empty() {
            return None;
        }

        Some((source_app, is_playing, title, artist, album, thumb_ref))
    }

    let empty = || MediaPollResult {
        snapshot: MediaSnapshot::default(),
        album_art_data_url: None,
        album_art_min_dim: 0,
    };

    let Ok(mgr_op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
        return empty();
    };
    let Ok(mgr) = mgr_op.get() else {
        return empty();
    };

    let Ok(current) = mgr.GetCurrentSession() else {
        return empty();
    };
    let Some((source_app, is_playing, title, artist, album, thumb_ref)) =
        inspect_session(&current)
    else {
        return empty();
    };
    let session = current;

    let (position_ms, duration_ms, updated_at_epoch_ms) = match session.GetTimelineProperties() {
        Ok(tl) => {
            let pos = tl
                .Position()
                .map(|d| (d.Duration.max(0) / 10_000) as u64)
                .unwrap_or(0);
            let start = tl
                .StartTime()
                .map(|d| (d.Duration.max(0) / 10_000) as u64)
                .unwrap_or(0);
            let end = tl
                .EndTime()
                .map(|d| (d.Duration.max(0) / 10_000) as u64)
                .unwrap_or(0);
            let dur = end.saturating_sub(start);
            let now_ms = now_epoch_ms();
            let adj_pos = if is_playing {
                if let Ok(last) = tl.LastUpdatedTime() {
                    let unix_epoch_1601_diff_100ns: i64 = 116_444_736_000_000_000;
                    let last_unix_ms = (last.UniversalTime - unix_epoch_1601_diff_100ns) / 10_000;
                    if last_unix_ms > 0 {
                        let elapsed =
                            (now_ms as i64 - last_unix_ms).clamp(0, 10 * 60 * 1000) as u64;
                        let candidate = pos.saturating_add(elapsed);
                        if dur > 0 {
                            candidate.min(dur)
                        } else {
                            candidate
                        }
                    } else {
                        pos
                    }
                } else {
                    pos
                }
            } else {
                pos
            };
            (adj_pos, dur, now_ms)
        }
        Err(_) => (0, 0, now_epoch_ms()),
    };

    let session_kind = classify_music_session(&source_app, &title, &album, duration_ms);
    if session_kind == SessionKind::Rejected {
        return empty();
    }
    let requires_lyrics_verification = session_kind == SessionKind::BrowserSongCandidate;

    let track_key = format!("{}|{}|{}", title.trim(), artist.trim(), album.trim());
    let track_changed = !title.trim().is_empty() && track_key != *last_art_track_key;
    if track_changed {
        *prev_track_thumb_hash = *last_thumb_hash;
        *track_switched_at_ms = now_epoch_ms();
        *last_art_track_key = track_key;
        *has_art_for_track = false;
    }

    let mut palette = None;
    let mut album_art_data_url = None;
    let mut album_art_min_dim = 0u32;

    if !title.trim().is_empty() {
        if let Some(bytes) = thumb_ref.as_ref().and_then(read_thumbnail_bytes) {
            let h = fnv1a_hash(&bytes);
            let same_as_prev_track = *prev_track_thumb_hash != 0 && h == *prev_track_thumb_hash;
            let waiting_for_fresh_smtc =
                same_as_prev_track && now_epoch_ms().saturating_sub(*track_switched_at_ms) < 2200;

            // Accept when SMTC delivers a fresh cover hash, or after 2.2s grace if it genuinely shares
            // the same album cover, or if SMTC swaps in a newer thumbnail later on the same track.
            if !waiting_for_fresh_smtc && (!*has_art_for_track || h != *last_thumb_hash) {
                *last_thumb_hash = h;
                *prev_track_thumb_hash = 0;
                palette = Some(extract_palette(&bytes));
                if let Some((url, min_dim)) = encode_album_art_data_url(&bytes) {
                    album_art_data_url = Some(url);
                    album_art_min_dim = min_dim;
                    *has_art_for_track = true;
                }
            }
        }
    }

    MediaPollResult {
        snapshot: MediaSnapshot {
            has_session: !title.trim().is_empty(),
            is_playing,
            title,
            artist,
            album,
            position_ms,
            duration_ms,
            updated_at_epoch_ms,
            source_app,
            palette,
            requires_lyrics_verification,
        },
        album_art_data_url,
        album_art_min_dim,
    }
}

#[cfg(not(windows))]
pub fn read_current_media(
    _last_art_track_key: &mut String,
    _has_art_for_track: &mut bool,
    _last_thumb_hash: &mut u64,
    _prev_track_thumb_hash: &mut u64,
    _track_switched_at_ms: &mut u64,
) -> MediaPollResult {
    MediaPollResult {
        snapshot: MediaSnapshot::default(),
        album_art_data_url: None,
        album_art_min_dim: 0,
    }
}

#[cfg(test)]
mod tests {
    use super::{classify_music_session, normalize_track_query, SessionKind};

    #[test]
    fn accepts_dedicated_music_apps() {
        assert_eq!(
            classify_music_session("Spotify.exe", "Super Shy", "", 154_000),
            SessionKind::VerifiedMusic
        );
        assert_eq!(
            classify_music_session("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "Super Shy", "", 154_000),
            SessionKind::VerifiedMusic
        );
        assert_eq!(
            classify_music_session("MSEdge._crx_cinhimbnkkaeohfgghhklpknlkffjgod", "Super Shy", "", 154_000),
            SessionKind::VerifiedMusic
        );
        assert_eq!(
            classify_music_session("com.github.th-ch.youtube-music", "Super Shy", "", 154_000),
            SessionKind::VerifiedMusic
        );
    }

    #[test]
    fn allows_youtube_songs_as_candidates_and_rejects_mvs_and_non_music() {
        assert_eq!(
            classify_music_session("chrome.exe", "NewJeans 'Super Shy' Official Audio", "", 155_000),
            SessionKind::BrowserSongCandidate
        );
        assert_eq!(
            classify_music_session(
                "Chrome._crx_agimnkijcaahngcdmfeangaknmldooml",
                "Super Shy",
                "",
                155_000
            ),
            SessionKind::BrowserSongCandidate
        );
        assert_eq!(
            classify_music_session("chrome.exe", "NewJeans (뉴진스) 'Super Shy' Official MV", "", 190_000),
            SessionKind::Rejected
        );
        assert_eq!(
            classify_music_session("msedge.exe", "Super Shy (M/V)", "", 190_000),
            SessionKind::Rejected
        );
        assert_eq!(
            classify_music_session("firefox.exe", "Reacting to NewJeans Super Shy", "", 600_000),
            SessionKind::Rejected
        );
        assert_eq!(
            classify_music_session("chrome.exe", "How to build a PC Tutorial", "", 720_000),
            SessionKind::Rejected
        );
    }

    #[test]
    fn accepts_browser_music_with_album_metadata() {
        assert_eq!(
            classify_music_session("chrome.exe", "Instant Crush", "Random Access Memories", 337_000),
            SessionKind::VerifiedMusic
        );
        assert_eq!(
            classify_music_session("msedge.exe", "After Hours", "After Hours", 361_000),
            SessionKind::VerifiedMusic
        );
    }

    #[test]
    fn normalizes_youtube_titles_and_channels_for_hires_lookup() {
        assert_eq!(
            normalize_track_query("NewJeans (뉴진스) 'Super Shy' Official Audio", "HYBE LABELS"),
            ("Super Shy".to_string(), "NewJeans".to_string())
        );
        assert_eq!(
            normalize_track_query("Kendrick Lamar - DNA. (Official Audio)", "KendrickLamarVEVO"),
            ("DNA.".to_string(), "Kendrick Lamar".to_string())
        );
        assert_eq!(
            normalize_track_query("Super Shy", "NewJeans - Topic"),
            ("Super Shy".to_string(), "NewJeans".to_string())
        );
    }
}
