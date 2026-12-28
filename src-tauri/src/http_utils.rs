use image::DynamicImage;
use serde::de::DeserializeOwned;
use std::io::Cursor;

pub const APP_USER_AGENT: &str =
    concat!("FisheyeLyricsWallpaper/", env!("CARGO_PKG_VERSION"), " (desktop-app)");
pub const MAX_JSON_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;
pub const MAX_IMAGE_DIM: u32 = 4096;
pub const MAX_LYRIC_FILE_BYTES: usize = 1024 * 1024;

/// Streams an HTTP response body while enforcing a hard byte limit.
pub async fn read_response_limited(
    mut resp: reqwest::Response,
    max_bytes: usize,
) -> Option<Vec<u8>> {
    if !resp.status().is_success() {
        return None;
    }
    if let Some(len) = resp.content_length() {
        if len > max_bytes as u64 {
            return None;
        }
    }
    let mut buf = Vec::new();
    while let Ok(Some(chunk)) = resp.chunk().await {
        if buf.len().saturating_add(chunk.len()) > max_bytes {
            return None;
        }
        buf.extend_from_slice(&chunk);
    }
    Some(buf)
}

/// Streams a JSON HTTP response up to `max_bytes` and deserializes it.
pub async fn read_json_limited<T: DeserializeOwned>(
    resp: reqwest::Response,
    max_bytes: usize,
) -> Option<T> {
    let bytes = read_response_limited(resp, max_bytes).await?;
    serde_json::from_slice(&bytes).ok()
}

/// Checks image header dimensions before decoding to prevent decompression bombs.
pub fn decode_image_bounded(bytes: &[u8]) -> Option<DynamicImage> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }
    let reader = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let (w, h) = reader.into_dimensions().ok()?;
    if w == 0 || h == 0 || w > MAX_IMAGE_DIM || h > MAX_IMAGE_DIM {
        return None;
    }
    let reader = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    reader.decode().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, ImageFormat, Rgba};

    #[test]
    fn rejects_empty_and_invalid_image_bytes() {
        assert!(decode_image_bounded(&[]).is_none());
        assert!(decode_image_bounded(b"not an image").is_none());
    }

    #[test]
    fn accepts_small_valid_png_and_rejects_oversized_png_header() {
        // Valid 2x2 PNG
        let img: ImageBuffer<Rgba<u8>, Vec<u8>> = ImageBuffer::new(2, 2);
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, ImageFormat::Png).unwrap();
        let valid_bytes = buf.into_inner();
        assert!(decode_image_bounded(&valid_bytes).is_some());

        // Craft a PNG IHDR with 5000x5000 dimensions (exceeds MAX_IMAGE_DIM = 4096)
        // PNG signature (8 bytes) + IHDR length (4) + "IHDR" (4) + width (4) + height (4)
        let mut forged = valid_bytes.clone();
        let too_big = (MAX_IMAGE_DIM + 1).to_be_bytes();
        forged[16..20].copy_from_slice(&too_big);
        forged[20..24].copy_from_slice(&too_big);
        assert!(decode_image_bounded(&forged).is_none());
    }
}
