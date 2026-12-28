use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumPalette {
    pub primary: String,   // True dominant color from cover (ZERO fake hue shifts!)
    pub secondary: String, // True secondary/darker tone from cover
    pub deep: String,      // True dark shadow color from cover
    pub highlight: String, // Crisp readable active lyric highlight tinted subtly from cover
    pub accent1: String,   // Soft readable Tier-2 color from cover
    pub accent2: String,   // Subtle muted Tier-1 color from cover
    pub accent3: String,
}

impl Default for AlbumPalette {
    fn default() -> Self {
        Self {
            primary: "#8A3330".to_string(),
            secondary: "#4D1A18".to_string(),
            deep: "#1B0B0A".to_string(),
            highlight: "#FBF4F3".to_string(),
            accent1: "#D99C99".to_string(),
            accent2: "#A87472".to_string(),
            accent3: "#6E2826".to_string(),
        }
    }
}

fn to_hex(r: f32, g: f32, b: f32) -> String {
    format!(
        "#{:02X}{:02X}{:02X}",
        (r.clamp(0.0, 1.0) * 255.0).round() as u8,
        (g.clamp(0.0, 1.0) * 255.0).round() as u8,
        (b.clamp(0.0, 1.0) * 255.0).round() as u8
    )
}

fn mix_rgb(a: (f32, f32, f32), b: (f32, f32, f32), t: f32) -> (f32, f32, f32) {
    (
        a.0 + (b.0 - a.0) * t,
        a.1 + (b.1 - a.1) * t,
        a.2 + (b.2 - a.2) * t,
    )
}

/// Extracts TRUE, faithful RGB colors straight from the album artwork pixels —
/// NO hue rotations, NO fake magenta/purple shifts, NO artificial saturation blasts!
/// So a deep blood-red cover yields exact blood-red + dark crimson + dusty rose.
pub fn extract_palette(bytes: &[u8]) -> AlbumPalette {
    let Some(img) = crate::http_utils::decode_image_bounded(bytes) else {
        return AlbumPalette::default();
    };
    let small = img
        .resize(48, 48, image::imageops::FilterType::Triangle)
        .to_rgba8();

    let mut sum_r = 0.0f32;
    let mut sum_g = 0.0f32;
    let mut sum_b = 0.0f32;
    let mut count = 0.0f32;

    let mut dark_r = 0.0f32;
    let mut dark_g = 0.0f32;
    let mut dark_b = 0.0f32;
    let mut dark_n = 0.0f32;

    let mut bright_r = 0.0f32;
    let mut bright_g = 0.0f32;
    let mut bright_b = 0.0f32;
    let mut bright_n = 0.0f32;

    for px in small.pixels() {
        if px[3] < 128 {
            continue;
        }
        let r = px[0] as f32 / 255.0;
        let g = px[1] as f32 / 255.0;
        let b = px[2] as f32 / 255.0;
        let luma = 0.299 * r + 0.587 * g + 0.114 * b;

        sum_r += r;
        sum_g += g;
        sum_b += b;
        count += 1.0;

        if luma < 0.28 {
            dark_r += r;
            dark_g += g;
            dark_b += b;
            dark_n += 1.0;
        } else if luma > 0.42 {
            bright_r += r;
            bright_g += g;
            bright_b += b;
            bright_n += 1.0;
        }
    }

    if count < 1.0 {
        return AlbumPalette::default();
    }

    let avg = (sum_r / count, sum_g / count, sum_b / count);
    let prim = if bright_n > 20.0 {
        (bright_r / bright_n, bright_g / bright_n, bright_b / bright_n)
    } else {
        avg
    };
    let sec = avg;
    let deep = if dark_n > 20.0 {
        (
            (dark_r / dark_n) * 0.85,
            (dark_g / dark_n) * 0.85,
            (dark_b / dark_n) * 0.85,
        )
    } else {
        (avg.0 * 0.35, avg.1 * 0.35, avg.2 * 0.35)
    };

    // Soft, natural, ultra-legible lyric colors derived straight from the cover's true RGB!
    let highlight = mix_rgb(prim, (1.0, 0.99, 0.98), 0.84);
    let accent1 = mix_rgb(prim, (0.96, 0.94, 0.94), 0.46);
    let accent2 = mix_rgb(sec, (0.85, 0.82, 0.82), 0.36);
    let accent3 = mix_rgb(sec, prim, 0.5);

    AlbumPalette {
        primary: to_hex(prim.0, prim.1, prim.2),
        secondary: to_hex(sec.0, sec.1, sec.2),
        deep: to_hex(deep.0, deep.1, deep.2),
        highlight: to_hex(highlight.0, highlight.1, highlight.2),
        accent1: to_hex(accent1.0, accent1.1, accent1.2),
        accent2: to_hex(accent2.0, accent2.1, accent2.2),
        accent3: to_hex(accent3.0, accent3.1, accent3.2),
    }
}
