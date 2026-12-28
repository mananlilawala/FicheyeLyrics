use crate::config::cache_dir;
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

fn http_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("FisheyeLyricsWallpaper/0.3.0 (desktop-app)")
            .connect_timeout(std::time::Duration::from_secs(2))
            .timeout(std::time::Duration::from_secs(4))
            .pool_max_idle_per_host(6)
            .build()
            .expect("reqwest client build")
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricWord {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
    pub words: Vec<LyricWord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedLyrics {
    pub source: String, // "betterlyrics" | "lrclib" | "cache" | "local" | "none"
    pub is_word_synced: bool,
    pub instrumental: bool,
    pub lines: Vec<LyricLine>,
}

impl SyncedLyrics {
    pub fn empty(source: &str, instrumental: bool) -> Self {
        Self {
            source: source.to_string(),
            is_word_synced: false,
            instrumental,
            lines: Vec::new(),
        }
    }
}

#[derive(Debug, Deserialize)]
struct BetterLyricsResp {
    ttml: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrclibTrack {
    instrumental: Option<bool>,
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
}

fn cache_key_path(title: &str, artist: &str, duration_secs: u64) -> PathBuf {
    let mut hasher = Sha256::new();
    // v2 cache prefix so old LRCLIB-only entries upgrade to BetterLyrics TTML
    hasher.update(b"v2::");
    hasher.update(title.trim().to_lowercase().as_bytes());
    hasher.update(b"::");
    hasher.update(artist.trim().to_lowercase().as_bytes());
    hasher.update(b"::");
    hasher.update((duration_secs / 3).to_string().as_bytes());
    let hex = format!("{:x}", hasher.finalize());
    cache_dir().join(format!("{hex}.json"))
}

fn load_cached(title: &str, artist: &str, duration_secs: u64) -> Option<SyncedLyrics> {
    let path = cache_key_path(title, artist, duration_secs);
    let raw = fs::read_to_string(path).ok()?;
    let mut parsed: SyncedLyrics = serde_json::from_str(&raw).ok()?;
    if parsed.source != "betterlyrics" && parsed.source != "lrclib" {
        parsed.source = "cache".to_string();
    }
    Some(parsed)
}

const MAX_CACHE_FILES: usize = 500;
const MAX_CACHE_BYTES: u64 = 20 * 1024 * 1024;

fn prune_cache_dir(dir: &std::path::Path, max_files: usize, max_bytes: u64) {
    let Ok(read_dir) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<(std::time::SystemTime, u64, PathBuf)> = Vec::new();
    let mut total_bytes: u64 = 0;

    for entry in read_dir.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if !meta.is_file() {
                continue;
            }
            let mtime = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
            let len = meta.len();
            total_bytes = total_bytes.saturating_add(len);
            entries.push((mtime, len, path));
        }
    }

    if entries.len() <= max_files && total_bytes <= max_bytes {
        return;
    }

    entries.sort_by_key(|(mtime, _, _)| *mtime);
    let mut remaining = entries.len();
    for (_, len, path) in entries {
        if remaining <= max_files && total_bytes <= max_bytes {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            remaining = remaining.saturating_sub(1);
            total_bytes = total_bytes.saturating_sub(len);
        }
    }
}

fn save_cached(title: &str, artist: &str, duration_secs: u64, lyrics: &SyncedLyrics) {
    let path = cache_key_path(title, artist, duration_secs);
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(lyrics) {
        if fs::write(&path, json).is_ok() {
            if let Some(parent) = path.parent() {
                prune_cache_dir(parent, MAX_CACHE_FILES, MAX_CACHE_BYTES);
            }
        }
    }
}

fn decode_xml_entities(input: &str) -> String {
    let mut out = input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&nbsp;", " ");
    // Handle numeric entities like &#8217;
    if out.contains("&#") {
        static NUM_RE: OnceLock<Regex> = OnceLock::new();
        let num_re = NUM_RE.get_or_init(|| Regex::new(r"&#(\d+);").unwrap());
        out = num_re
            .replace_all(&out, |caps: &regex::Captures| {
                caps[1]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| caps[0].to_string())
            })
            .into_owned();
    }
    out
}

/// Parses fractional seconds (`""`, `"5"`, `"45"`, `"123"`, `"1234"`) into milliseconds without slicing non-ASCII text.
fn parse_frac_ms(frac: &str) -> Option<u64> {
    if frac.is_empty() {
        return Some(0);
    }
    if !frac.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let slice = frac.get(..3).unwrap_or(frac);
    let val = slice.parse::<u64>().ok()?;
    Some(match slice.len() {
        1 => val * 100,
        2 => val * 10,
        _ => val,
    })
}

/// Parses TTML timestamps: `ss.fff`, `m:ss.fff`, or `hh:mm:ss.fff`
fn parse_ttml_time_ms(raw: &str) -> Option<u64> {
    let s = raw.trim().trim_end_matches('s');
    let parts: Vec<&str> = s.split(':').collect();
    let parse_sec_frac = |sf: &str| -> Option<u64> {
        let mut it = sf.split('.');
        let secs = it.next()?.parse::<u64>().ok()?;
        let frac = it.next().unwrap_or("");
        if it.next().is_some() {
            return None;
        }
        let ms = parse_frac_ms(frac)?;
        Some(secs * 1000 + ms)
    };
    match parts.len() {
        1 => parse_sec_frac(parts[0]),
        2 => {
            let mins = parts[0].parse::<u64>().ok()?;
            let sec_ms = parse_sec_frac(parts[1])?;
            Some(mins * 60_000 + sec_ms)
        }
        3 => {
            let hrs = parts[0].parse::<u64>().ok()?;
            let mins = parts[1].parse::<u64>().ok()?;
            let sec_ms = parse_sec_frac(parts[2])?;
            Some(hrs * 3_600_000 + mins * 60_000 + sec_ms)
        }
        _ => None,
    }
}

/// Parses Apple Music / BetterLyrics TTML into word-level `LyricLine`s.
pub fn parse_ttml(raw: &str, total_duration_ms: u64) -> (Vec<LyricLine>, bool) {
    static P_RE: OnceLock<Regex> = OnceLock::new();
    static ATTR_BEGIN_RE: OnceLock<Regex> = OnceLock::new();
    static ATTR_END_RE: OnceLock<Regex> = OnceLock::new();
    static SPAN_RE: OnceLock<Regex> = OnceLock::new();
    static STRIP_TAGS_RE: OnceLock<Regex> = OnceLock::new();
    static BG_RE: OnceLock<Regex> = OnceLock::new();

    let p_re = P_RE.get_or_init(|| Regex::new(r#"(?s)<p\b([^>]*)>(.*?)</p>"#).unwrap());
    let attr_begin_re = ATTR_BEGIN_RE.get_or_init(|| Regex::new(r#"\bbegin="([^"]+)""#).unwrap());
    let attr_end_re = ATTR_END_RE.get_or_init(|| Regex::new(r#"\bend="([^"]+)""#).unwrap());
    let span_re = SPAN_RE.get_or_init(|| Regex::new(r#"(?s)<span\b([^>]*)>([^<]*)</span>"#).unwrap());
    let strip_tags_re = STRIP_TAGS_RE.get_or_init(|| Regex::new(r"(?s)<[^>]+>").unwrap());
    let bg_re = BG_RE.get_or_init(|| Regex::new(r#"(?s)<span[^>]*ttm:role="x-bg"[^>]*>.*?</span>"#).unwrap());

    let mut lines: Vec<LyricLine> = Vec::new();
    let mut is_word_synced = false;

    for pc in p_re.captures_iter(raw) {
        let p_attrs = &pc[1];
        let p_inner = &pc[2];

        let Some(p_begin_s) = attr_begin_re.captures(p_attrs).map(|c| c[1].to_string()) else {
            continue;
        };
        let Some(start_ms) = parse_ttml_time_ms(&p_begin_s) else {
            continue;
        };
        let end_ms_opt = attr_end_re
            .captures(p_attrs)
            .and_then(|c| parse_ttml_time_ms(&c[1]));

        // Strip nested background-vocal spans (`ttm:role="x-bg"`) so main lines stay crisp
        let cleaned_inner = bg_re.replace_all(p_inner, "");

        let mut words: Vec<LyricWord> = Vec::new();
        for sc in span_re.captures_iter(&cleaned_inner) {
            let s_attrs = &sc[1];
            let s_text = decode_xml_entities(&sc[2]);
            let trimmed = s_text.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Some(wb_s) = attr_begin_re.captures(s_attrs).map(|c| c[1].to_string()) {
                if let Some(w_start) = parse_ttml_time_ms(&wb_s) {
                    let w_end = attr_end_re
                        .captures(s_attrs)
                        .and_then(|c| parse_ttml_time_ms(&c[1]))
                        .unwrap_or(w_start + 320)
                        .max(w_start + 70);
                    words.push(LyricWord {
                        text: trimmed.to_string(),
                        start_ms: w_start,
                        end_ms: w_end,
                    });
                }
            }
        }

        if !words.is_empty() {
            is_word_synced = true;
            // Reconstruct readable line text respecting spacing from TTML inner text
            let full_text = decode_xml_entities(&strip_tags_re.replace_all(&cleaned_inner, ""))
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            let line_text = if full_text.is_empty() {
                words
                    .iter()
                    .map(|w| w.text.as_str())
                    .collect::<Vec<_>>()
                    .join(" ")
            } else {
                full_text
            };
            let end_ms = end_ms_opt
                .unwrap_or_else(|| words.last().map(|w| w.end_ms).unwrap_or(start_ms + 3000))
                .max(start_ms + 250);
            lines.push(LyricLine {
                start_ms,
                end_ms,
                text: line_text,
                words,
            });
        } else {
            let plain = decode_xml_entities(&strip_tags_re.replace_all(&cleaned_inner, ""))
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            if !plain.is_empty() {
                let end_ms = end_ms_opt.unwrap_or(start_ms + 3500).max(start_ms + 300);
                let est_words = distribute_words(&plain, start_ms, end_ms);
                lines.push(LyricLine {
                    start_ms,
                    end_ms,
                    text: plain,
                    words: est_words,
                });
            }
        }
    }

    lines.sort_by_key(|l| l.start_ms);

    // Fill missing end times cleanly without overflowing next line
    let len = lines.len();
    for i in 0..len {
        let next_start = lines.get(i + 1).map(|l| l.start_ms);
        if lines[i].end_ms <= lines[i].start_ms {
            lines[i].end_ms = match next_start {
                Some(ns) if ns > lines[i].start_ms => ns,
                _ => {
                    if total_duration_ms > lines[i].start_ms + 400 {
                        total_duration_ms.min(lines[i].start_ms + 5000)
                    } else {
                        lines[i].start_ms + 3500
                    }
                }
            };
        }
    }

    (lines, is_word_synced)
}

fn ts_to_ms(mins: u64, secs: u64, frac_str: &str) -> u64 {
    let ms = parse_frac_ms(frac_str).unwrap_or(0);
    (mins * 60 + secs) * 1000 + ms
}

/// Estimates word-level timings smoothly across a line when only line-level timestamps exist.
fn distribute_words(text: &str, start_ms: u64, end_ms: u64) -> Vec<LyricWord> {
    let tokens: Vec<&str> = text.split_whitespace().collect();
    if tokens.is_empty() {
        return Vec::new();
    }
    let total_dur = end_ms.saturating_sub(start_ms).max(400);
    let weights: Vec<f64> = tokens
        .iter()
        .map(|w| {
            let len = w.chars().count().max(1) as f64;
            len.powf(0.65) + 0.65
        })
        .collect();
    let sum: f64 = weights.iter().sum();

    let mut cursor = start_ms as f64;
    let mut words = Vec::with_capacity(tokens.len());
    for (i, token) in tokens.iter().enumerate() {
        let slice = (weights[i] / sum) * total_dur as f64;
        let w_start = cursor.round() as u64;
        let w_end = if i + 1 == tokens.len() {
            end_ms.max(w_start + 120)
        } else {
            (cursor + slice).round() as u64
        };
        words.push(LyricWord {
            text: (*token).to_string(),
            start_ms: w_start,
            end_ms: w_end.max(w_start + 80),
        });
        cursor += slice;
    }
    words
}

/// Parses standard LRC and enhanced word-level LRC (`<mm:ss.xx>word`)
pub fn parse_lrc(raw: &str, total_duration_ms: u64) -> (Vec<LyricLine>, bool) {
    static LINE_RE: OnceLock<Regex> = OnceLock::new();
    static WORD_RE: OnceLock<Regex> = OnceLock::new();
    let line_re = LINE_RE.get_or_init(|| Regex::new(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$").unwrap());
    let word_re = WORD_RE.get_or_init(|| Regex::new(r"<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>\s*([^<]+)").unwrap());

    type LrcEntry = (u64, String, Vec<(u64, String)>);
    let mut entries: Vec<LrcEntry> = Vec::new();
    let mut any_word_timed = false;

    for raw_line in raw.lines() {
        let trimmed = raw_line.trim();
        let Some(caps) = line_re.captures(trimmed) else {
            continue;
        };
        let mins: u64 = caps[1].parse().unwrap_or(0);
        let secs: u64 = caps[2].parse().unwrap_or(0);
        let frac = caps.get(3).map(|m| m.as_str()).unwrap_or("");
        let start_ms = ts_to_ms(mins, secs, frac);
        let body = caps[4].trim();
        if body.is_empty() {
            continue;
        }

        let word_matches: Vec<(u64, String)> = word_re
            .captures_iter(body)
            .filter_map(|wc| {
                let wm: u64 = wc[1].parse().unwrap_or(0);
                let ws: u64 = wc[2].parse().unwrap_or(0);
                let wf = wc.get(3).map(|m| m.as_str()).unwrap_or("");
                let w_text = wc[4].trim().to_string();
                if w_text.is_empty() {
                    None
                } else {
                    Some((ts_to_ms(wm, ws, wf), w_text))
                }
            })
            .collect();

        if !word_matches.is_empty() {
            any_word_timed = true;
            let clean = word_matches
                .iter()
                .map(|(_, t)| t.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            entries.push((start_ms, clean, word_matches));
        } else {
            entries.push((start_ms, body.to_string(), Vec::new()));
        }
    }

    entries.sort_by_key(|(ms, _, _)| *ms);

    let mut lines = Vec::with_capacity(entries.len());
    for i in 0..entries.len() {
        let (start_ms, ref text, ref raw_words) = entries[i];
        let next_start = entries.get(i + 1).map(|(ms, _, _)| *ms);
        let end_ms = match next_start {
            Some(ns) if ns > start_ms => ns.min(start_ms + 9500),
            _ => {
                if total_duration_ms > start_ms + 500 {
                    total_duration_ms.min(start_ms + 6000)
                } else {
                    start_ms + 4000
                }
            }
        };

        let words = if !raw_words.is_empty() {
            raw_words
                .iter()
                .enumerate()
                .map(|(wi, (ws, wt))| {
                    let we = raw_words
                        .get(wi + 1)
                        .map(|(nws, _)| *nws)
                        .unwrap_or(end_ms)
                        .max(*ws + 90);
                    LyricWord {
                        text: wt.clone(),
                        start_ms: *ws,
                        end_ms: we,
                    }
                })
                .collect()
        } else {
            distribute_words(text, start_ms, end_ms)
        };

        lines.push(LyricLine {
            start_ms,
            end_ms,
            text: text.clone(),
            words,
        });
    }

    (lines, any_word_timed)
}

/// Parses SRT / WebVTT subtitle files into synced lyrics lines
pub fn parse_srt_or_vtt(raw: &str) -> Vec<LyricLine> {
    static TIME_RE: OnceLock<Regex> = OnceLock::new();
    let time_re = TIME_RE.get_or_init(|| {
        Regex::new(r"(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})")
            .unwrap()
    });
    let mut lines = Vec::new();
    let normalized = raw.replace("\r\n", "\n");

    for block in normalized.split("\n\n") {
        let mut iter = block.lines().map(str::trim).filter(|l| !l.is_empty());
        let mut found_time: Option<(u64, u64)> = None;
        let mut text_parts = Vec::new();
        for l in iter.by_ref() {
            if l.starts_with("WEBVTT") || l.starts_with("NOTE") {
                continue;
            }
            if found_time.is_none() {
                if let Some(c) = time_re.captures(l) {
                    let sh: u64 = c[1].parse().unwrap_or(0);
                    let sm: u64 = c[2].parse().unwrap_or(0);
                    let ss: u64 = c[3].parse().unwrap_or(0);
                    let sms = c.get(4).map(|m| m.as_str()).unwrap_or("0");
                    let eh: u64 = c[5].parse().unwrap_or(0);
                    let em: u64 = c[6].parse().unwrap_or(0);
                    let es: u64 = c[7].parse().unwrap_or(0);
                    let ems = c.get(8).map(|m| m.as_str()).unwrap_or("0");
                    let start = ts_to_ms(sh * 60 + sm, ss, sms);
                    let end = ts_to_ms(eh * 60 + em, es, ems);
                    found_time = Some((start, end));
                    continue;
                }
                if l.chars().all(|ch| ch.is_ascii_digit()) {
                    continue;
                }
            } else {
                text_parts.push(l);
            }
        }
        if let Some((start_ms, end_ms)) = found_time {
            let text = text_parts.join(" ").trim().to_string();
            if !text.is_empty() {
                let safe_end = end_ms.max(start_ms + 400);
                let words = distribute_words(&text, start_ms, safe_end);
                lines.push(LyricLine {
                    start_ms,
                    end_ms: safe_end,
                    text,
                    words,
                });
            }
        }
    }

    lines.sort_by_key(|l| l.start_ms);
    lines
}

fn parse_plain_fallback(raw: &str, duration_ms: u64) -> Vec<LyricLine> {
    let text_lines: Vec<&str> = raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    if text_lines.is_empty() {
        return Vec::new();
    }
    let span = duration_ms.max((text_lines.len() as u64) * 3500);
    let step = span / text_lines.len() as u64;
    text_lines
        .iter()
        .enumerate()
        .map(|(i, text)| {
            let start_ms = i as u64 * step;
            let end_ms = start_ms + step;
            LyricLine {
                start_ms,
                end_ms,
                text: (*text).to_string(),
                words: distribute_words(text, start_ms, end_ms),
            }
        })
        .collect()
}

pub fn parse_local_file_content(filename: &str, content: &str, duration_ms: u64) -> SyncedLyrics {
    let lower = filename.to_lowercase();
    if lower.ends_with(".ttml") || content.contains("<tt ") {
        let (lines, is_word_synced) = parse_ttml(content, duration_ms);
        return SyncedLyrics {
            source: "local".to_string(),
            is_word_synced,
            instrumental: false,
            lines,
        };
    }
    if lower.ends_with(".srt") || lower.ends_with(".vtt") {
        let lines = parse_srt_or_vtt(content);
        return SyncedLyrics {
            source: "local".to_string(),
            is_word_synced: false,
            instrumental: false,
            lines,
        };
    }
    let (lines, is_word_synced) = parse_lrc(content, duration_ms);
    if !lines.is_empty() {
        return SyncedLyrics {
            source: "local".to_string(),
            is_word_synced,
            instrumental: false,
            lines,
        };
    }
    SyncedLyrics {
        source: "local".to_string(),
        is_word_synced: false,
        instrumental: false,
        lines: parse_plain_fallback(content, duration_ms),
    }
}

async fn fetch_ttml_from_url(
    client: &reqwest::Client,
    url: &str,
    duration_ms: u64,
) -> Option<SyncedLyrics> {
    let resp = client.get(url).send().await.ok()?;
    let body = crate::http_utils::read_json_limited::<BetterLyricsResp>(
        resp,
        crate::http_utils::MAX_JSON_BYTES,
    )
    .await?;
    let ttml = body.ttml.as_deref().filter(|s| !s.trim().is_empty())?;
    let (lines, is_word_synced) = parse_ttml(ttml, duration_ms);
    if lines.is_empty() {
        return None;
    }
    Some(SyncedLyrics {
        source: "betterlyrics".to_string(),
        is_word_synced,
        instrumental: false,
        lines,
    })
}

async fn fetch_better_lyrics(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration_secs: u64,
    duration_ms: u64,
) -> Option<SyncedLyrics> {
    let primary_url = if duration_secs == 0 {
        format!(
            "https://api.betterlyrics.org/getLyrics?s={}&a={}",
            urlencoding::encode(title),
            urlencoding::encode(artist)
        )
    } else {
        format!(
            "https://api.betterlyrics.org/getLyrics?s={}&a={}&d={}",
            urlencoding::encode(title),
            urlencoding::encode(artist),
            duration_secs
        )
    };
    let mirror_url = format!(
        "https://lyrics-api.boidu.dev/getLyrics?s={}&a={}",
        urlencoding::encode(title),
        urlencoding::encode(artist)
    );

    let (res_a, res_b) = tokio::join!(
        fetch_ttml_from_url(client, &primary_url, duration_ms),
        fetch_ttml_from_url(client, &mirror_url, duration_ms)
    );
    res_a.or(res_b)
}

async fn fetch_lrclib(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: &str,
    duration_secs: u64,
    duration_ms: u64,
) -> SyncedLyrics {
    let get_url = format!(
        "https://lrclib.net/api/get?track_name={}&artist_name={}&album_name={}&duration={}",
        urlencoding::encode(title),
        urlencoding::encode(artist),
        urlencoding::encode(album),
        duration_secs
    );

    let mut matched: Option<LrclibTrack> = None;
    if let Ok(resp) = client.get(&get_url).send().await {
        matched = crate::http_utils::read_json_limited::<LrclibTrack>(
            resp,
            crate::http_utils::MAX_JSON_BYTES,
        )
        .await;
    }

    if matched
        .as_ref()
        .and_then(|t| t.synced_lyrics.as_deref())
        .is_none()
    {
        let query = if artist.is_empty() {
            title.to_string()
        } else {
            format!("{title} {artist}")
        };
        let search_url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(&query)
        );
        if let Ok(resp) = client.get(&search_url).send().await {
            if let Some(list) = crate::http_utils::read_json_limited::<Vec<LrclibTrack>>(
                resp,
                crate::http_utils::MAX_JSON_BYTES,
            )
            .await
            {
                if let Some(best) = list.into_iter().find(|t| {
                    t.synced_lyrics
                        .as_deref()
                        .map(|s| !s.trim().is_empty())
                        .unwrap_or(false)
                }) {
                    matched = Some(best);
                }
            }
        }
    }

    match matched {
        Some(track) if track.instrumental.unwrap_or(false) => {
            SyncedLyrics::empty("lrclib", true)
        }
        Some(track) => {
            if let Some(synced) = track.synced_lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
                let (lines, is_word_synced) = parse_lrc(synced, duration_ms);
                SyncedLyrics {
                    source: "lrclib".to_string(),
                    is_word_synced,
                    instrumental: false,
                    lines,
                }
            } else if let Some(plain) = track.plain_lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
                SyncedLyrics {
                    source: "lrclib".to_string(),
                    is_word_synced: false,
                    instrumental: false,
                    lines: parse_plain_fallback(plain, duration_ms),
                }
            } else {
                SyncedLyrics::empty("none", false)
            }
        }
        None => SyncedLyrics::empty("none", false),
    }
}

/// Fetches synced lyrics trying BetterLyrics (word-by-word TTML) and LRCLIB
/// in parallel, with persistent disk caching and a pooled HTTP client.
pub async fn fetch_lyrics(
    title: &str,
    artist: &str,
    album: &str,
    duration_ms: u64,
    bypass_cache: bool,
) -> SyncedLyrics {
    let clean_title = title.trim();
    let clean_artist = artist.trim();
    if clean_title.is_empty() {
        return SyncedLyrics::empty("none", false);
    }
    let duration_secs = duration_ms / 1000;

    if !bypass_cache {
        if let Some(cached) = load_cached(clean_title, clean_artist, duration_secs) {
            return cached;
        }
    }

    let client = http_client();
    let album_clean = album.trim();

    // Race BetterLyrics TTML + LRCLIB concurrently so fallback never waits on two serial timeouts
    let (bl_res, lrc_res) = tokio::join!(
        fetch_better_lyrics(client, clean_title, clean_artist, duration_secs, duration_ms),
        fetch_lrclib(client, clean_title, clean_artist, album_clean, duration_secs, duration_ms)
    );

    let result = if let Some(bl) = bl_res {
        bl
    } else {
        lrc_res
    };

    if !result.lines.is_empty() || result.instrumental {
        save_cached(clean_title, clean_artist, duration_secs, &result);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ttml_time_parses_valid_and_rejects_non_ascii_without_panic() {
        assert_eq!(parse_ttml_time_ms("5.2s"), Some(5200));
        assert_eq!(parse_ttml_time_ms("1:05.45"), Some(65450));
        assert_eq!(parse_ttml_time_ms("01:02:03.4567"), Some(3_723_456));
        assert_eq!(parse_ttml_time_ms(""), None);
        assert_eq!(parse_ttml_time_ms("abc"), None);
        // Non-ASCII multi-byte UTF-8 in fractional part must return None instead of panicking
        assert_eq!(parse_ttml_time_ms("1.éé"), None);
        assert_eq!(parse_ttml_time_ms("0:02.🎵🎶"), None);
        assert_eq!(parse_ttml_time_ms("1:2:3:4"), None);
    }

    #[test]
    fn parse_ttml_word_synced_unicode_and_malformed() {
        let ttml = r#"
        <tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
          <body><div>
            <p begin="0:01.00" end="0:04.50">
              <span begin="0:01.00" end="0:02.00">Lanterns</span>
              <span begin="0:02.10" end="0:03.20">glowing &amp; bright&#8217;</span>
              <span ttm:role="x-bg"><span begin="0:03.00" end="0:04.00">(echo)</span></span>
            </p>
            <p begin="invalid" end="0:05.00">Skipped line</p>
            <p begin="0:05.00">夜空に星が流れる</p>
          </div></body>
        </tt>"#;

        let (lines, word_synced) = parse_ttml(ttml, 20_000);
        assert!(word_synced);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].start_ms, 1000);
        assert_eq!(lines[0].words.len(), 2);
        assert_eq!(lines[0].words[0].text, "Lanterns");
        assert_eq!(lines[0].words[1].text, "glowing & bright’");
        assert_eq!(lines[1].text, "夜空に星が流れる");
        assert!(!lines[1].words.is_empty());
    }

    #[test]
    fn parse_lrc_standard_enhanced_and_malformed() {
        let lrc = "\
[ti:Made Up Song]
not a timestamp line
[00:12.50] Café lights under rain
[00:04.1] <00:04.10> Paper <00:05.20> boats <00:06.30> drift
[00:20.00]
";
        let (lines, word_synced) = parse_lrc(lrc, 30_000);
        assert!(word_synced);
        assert_eq!(lines.len(), 2);
        // Sorted by timestamp
        assert_eq!(lines[0].start_ms, 4100);
        assert_eq!(lines[0].words.len(), 3);
        assert_eq!(lines[0].words[1].text, "boats");
        assert_eq!(lines[1].start_ms, 12500);
        assert_eq!(lines[1].text, "Café lights under rain");
    }

    #[test]
    fn parse_srt_and_vtt_with_unicode_and_bad_blocks() {
        let vtt = "WEBVTT\r\n\r\nNOTE ignore this comment\r\n\r\n1\r\n00:00:02.500 --> 00:00:05.000\r\nSilver clouds drift\r\n\r\nbad block without timestamp\r\n\r\n2\r\n00:00:06,000 --> 00:00:08,250\r\n夢の中で 🌙\r\n";
        let lines = parse_srt_or_vtt(vtt);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].start_ms, 2500);
        assert_eq!(lines[0].end_ms, 5000);
        assert_eq!(lines[0].text, "Silver clouds drift");
        assert_eq!(lines[1].start_ms, 6000);
        assert_eq!(lines[1].text, "夢の中で 🌙");
    }

    #[test]
    fn parse_plain_text_and_local_file_dispatch() {
        let plain = "First made-up line\n\nSecond café line\nThird 星 line";
        let parsed = parse_local_file_content("notes.txt", plain, 12_000);
        assert_eq!(parsed.source, "local");
        assert!(!parsed.is_word_synced);
        assert_eq!(parsed.lines.len(), 3);
        assert_eq!(parsed.lines[0].start_ms, 0);
        assert_eq!(parsed.lines[1].start_ms, 4000);
        assert_eq!(parsed.lines[2].text, "Third 星 line");

        let empty = parse_local_file_content("empty.txt", "   \n  ", 10_000);
        assert!(empty.lines.is_empty());
    }

    #[test]
    fn prune_cache_dir_removes_oldest_files_first() {
        let temp_dir = std::env::temp_dir().join(format!(
            "ficheye_cache_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let base = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_700_000_000);
        for i in 0..4u64 {
            let p = temp_dir.join(format!("track_{i}.json"));
            let f = fs::File::create(&p).unwrap();
            use std::io::Write;
            let mut f = f;
            f.write_all(b"{\"lines\":[]}").unwrap();
            let _ = f.set_modified(base + std::time::Duration::from_secs(i * 10));
        }

        // Cap at 2 files: track_0 and track_1 (oldest) must be removed, track_2 and track_3 kept
        prune_cache_dir(&temp_dir, 2, 1024 * 1024);
        assert!(!temp_dir.join("track_0.json").exists());
        assert!(!temp_dir.join("track_1.json").exists());
        assert!(temp_dir.join("track_2.json").exists());
        assert!(temp_dir.join("track_3.json").exists());

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
