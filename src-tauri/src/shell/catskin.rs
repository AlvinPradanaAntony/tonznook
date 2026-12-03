//! Custom 3D-Buddy image skin storage (`idle`, `sleep`, `talk` slots).
//!
//! Files live under `app_local_data_dir()/catskin/` rather than WebView
//! `localStorage` so animated GIF/WebP/PNG skins up to 8 MiB can be shared
//! cleanly between the `"notch"` shell and `"cat"` free-buddy window.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

pub const MAX_SKIN_BYTES: usize = 8 * 1024 * 1024;
const SKINS_META_FILE: &str = "skins.json";
const BASE64_TABLE: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SkinSlot {
    Idle,
    Sleep,
    Talk,
}

impl SkinSlot {
    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "idle" => Ok(Self::Idle),
            "sleep" => Ok(Self::Sleep),
            "talk" => Ok(Self::Talk),
            _ => Err(format!("Unsupported buddy skin slot: {raw}")),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Sleep => "sleep",
            Self::Talk => "talk",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ImageFormat {
    pub ext: &'static str,
    pub mime: &'static str,
}

/// Validates supported raster/animated image signatures (PNG, GIF, WebP, JPEG).
pub fn sniff_image_format(bytes: &[u8]) -> Option<ImageFormat> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(ImageFormat {
            ext: "png",
            mime: "image/png",
        });
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some(ImageFormat {
            ext: "gif",
            mime: "image/gif",
        });
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(ImageFormat {
            ext: "webp",
            mime: "image/webp",
        });
    }
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some(ImageFormat {
            ext: "jpg",
            mime: "image/jpeg",
        });
    }
    None
}

fn mime_for_filename(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else {
        "image/png"
    }
}

pub fn encode_base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = *chunk.get(1).unwrap_or(&0) as usize;
        let b2 = *chunk.get(2).unwrap_or(&0) as usize;

        out.push(BASE64_TABLE[(b0 >> 2) & 0x3F] as char);
        out.push(BASE64_TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        if chunk.len() > 1 {
            out.push(BASE64_TABLE[((b1 & 0x0F) << 2) | (b2 >> 6)] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(BASE64_TABLE[b2 & 0x3F] as char);
        } else {
            out.push('=');
        }
    }
    out
}

pub fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let payload = match input.find(";base64,") {
        Some(idx) => &input[idx + 8..],
        None => input,
    };
    let clean: Vec<u8> = payload
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.is_empty() || !clean.len().is_multiple_of(4) {
        return Err("Invalid base64 image payload".to_string());
    }

    let decode_char = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("Invalid character in base64 image payload".to_string()),
        }
    };

    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    let (chunks, _) = clean.as_chunks::<4>();
    for (idx, chunk) in chunks.iter().enumerate() {
        let is_last = idx == (clean.len() / 4) - 1;
        let pad = usize::from(chunk[2] == b'=') + usize::from(chunk[3] == b'=');
        if pad > 0 && !is_last {
            return Err("Unexpected base64 padding".to_string());
        }
        let v0 = decode_char(chunk[0])?;
        let v1 = decode_char(chunk[1])?;
        let v2 = if chunk[2] == b'=' {
            0
        } else {
            decode_char(chunk[2])?
        };
        let v3 = if chunk[3] == b'=' {
            0
        } else {
            decode_char(chunk[3])?
        };

        out.push((v0 << 2) | (v1 >> 4));
        if chunk[2] != b'=' {
            out.push((v1 << 4) | (v2 >> 2));
        }
        if chunk[3] != b'=' {
            out.push((v2 << 6) | v3);
        }
    }
    Ok(out)
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatSkinMeta {
    pub idle: Option<String>,
    pub sleep: Option<String>,
    pub talk: Option<String>,
    pub at: u64,
}

impl CatSkinMeta {
    fn slot_mut(&mut self, slot: SkinSlot) -> &mut Option<String> {
        match slot {
            SkinSlot::Idle => &mut self.idle,
            SkinSlot::Sleep => &mut self.sleep,
            SkinSlot::Talk => &mut self.talk,
        }
    }

    fn slot_ref(&self, slot: SkinSlot) -> Option<&str> {
        match slot {
            SkinSlot::Idle => self.idle.as_deref(),
            SkinSlot::Sleep => self.sleep.as_deref(),
            SkinSlot::Talk => self.talk.as_deref(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatSkinUrls {
    pub idle: Option<String>,
    pub sleep: Option<String>,
    pub talk: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatSkinBundle {
    pub meta: CatSkinMeta,
    pub urls: CatSkinUrls,
}

#[derive(Clone, Default)]
pub struct CatSkinState {
    lock: Arc<Mutex<()>>,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn skins_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve local data dir: {e}"))?;
    Ok(base.join("catskin"))
}

fn read_meta(dir: &Path) -> CatSkinMeta {
    let path = dir.join(SKINS_META_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<CatSkinMeta>(&raw).ok())
        .unwrap_or_default()
}

fn write_meta(dir: &Path, meta: &CatSkinMeta) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("Failed creating skin dir: {e}"))?;
    let json = serde_json::to_string_pretty(meta)
        .map_err(|e| format!("Failed serializing skin meta: {e}"))?;
    fs::write(dir.join(SKINS_META_FILE), json)
        .map_err(|e| format!("Failed writing skin meta: {e}"))
}

fn remove_slot_files(dir: &Path, slot: SkinSlot) {
    let prefix = format!("{}.", slot.as_str());
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_string_lossy().starts_with(&prefix) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

fn read_slot_data_url(dir: &Path, file_name: Option<&str>) -> Option<String> {
    let name = file_name?;
    // Prevent path traversal from corrupted metadata files
    if Path::new(name).components().count() != 1 {
        return None;
    }
    let bytes = fs::read(dir.join(name)).ok()?;
    let mime = sniff_image_format(&bytes)
        .map(|fmt| fmt.mime)
        .unwrap_or_else(|| mime_for_filename(name));
    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

fn build_bundle(dir: &Path, meta: CatSkinMeta) -> CatSkinBundle {
    let urls = CatSkinUrls {
        idle: read_slot_data_url(dir, meta.idle.as_deref()),
        sleep: read_slot_data_url(dir, meta.sleep.as_deref()),
        talk: read_slot_data_url(dir, meta.talk.as_deref()),
    };
    CatSkinBundle { meta, urls }
}

#[tauri::command]
pub fn cat_skin_save(
    app: AppHandle,
    state: State<'_, CatSkinState>,
    slot: String,
    data_base64: String,
) -> Result<CatSkinBundle, String> {
    let parsed_slot = SkinSlot::parse(&slot)?;
    let bytes = decode_base64(&data_base64)?;
    if bytes.len() > MAX_SKIN_BYTES {
        return Err("Image is larger than 8 MB".to_string());
    }
    let fmt = sniff_image_format(&bytes)
        .ok_or_else(|| "Unsupported image format (use PNG, GIF, WebP, or JPEG)".to_string())?;

    let dir = skins_dir(&app)?;
    let _guard = state.lock.lock().map_err(|_| "Skin store poisoned".to_string())?;

    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating skin dir: {e}"))?;
    remove_slot_files(&dir, parsed_slot);

    let file_name = format!("{}.{}", parsed_slot.as_str(), fmt.ext);
    fs::write(dir.join(&file_name), &bytes)
        .map_err(|e| format!("Failed writing skin file: {e}"))?;

    let mut meta = read_meta(&dir);
    *meta.slot_mut(parsed_slot) = Some(file_name);
    meta.at = now_epoch_ms();
    write_meta(&dir, &meta)?;

    let bundle = build_bundle(&dir, meta);
    let _ = app.emit("cat://skin", &bundle);
    Ok(bundle)
}

#[tauri::command]
pub fn cat_skin_clear(
    app: AppHandle,
    state: State<'_, CatSkinState>,
    slot: Option<String>,
) -> Result<CatSkinBundle, String> {
    let dir = skins_dir(&app)?;
    let _guard = state.lock.lock().map_err(|_| "Skin store poisoned".to_string())?;

    let mut meta = read_meta(&dir);
    let target = slot.as_deref().unwrap_or("all");
    if target == "all" {
        for s in [SkinSlot::Idle, SkinSlot::Sleep, SkinSlot::Talk] {
            remove_slot_files(&dir, s);
            *meta.slot_mut(s) = None;
        }
    } else {
        let parsed = SkinSlot::parse(target)?;
        remove_slot_files(&dir, parsed);
        *meta.slot_mut(parsed) = None;
    }

    meta.at = if meta.slot_ref(SkinSlot::Idle).is_some()
        || meta.slot_ref(SkinSlot::Sleep).is_some()
        || meta.slot_ref(SkinSlot::Talk).is_some()
    {
        now_epoch_ms()
    } else {
        0
    };
    if dir.exists() {
        write_meta(&dir, &meta)?;
    }

    let bundle = build_bundle(&dir, meta);
    let _ = app.emit("cat://skin", &bundle);
    Ok(bundle)
}

#[tauri::command]
pub fn cat_skin_data(
    app: AppHandle,
    state: State<'_, CatSkinState>,
) -> Result<CatSkinBundle, String> {
    let dir = skins_dir(&app)?;
    let _guard = state.lock.lock().map_err(|_| "Skin store poisoned".to_string())?;
    let meta = read_meta(&dir);
    Ok(build_bundle(&dir, meta))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sniffs_supported_formats_and_rejects_unknown() {
        assert_eq!(
            sniff_image_format(b"\x89PNG\r\n\x1a\n\x00\x00\x00"),
            Some(ImageFormat {
                ext: "png",
                mime: "image/png",
            })
        );
        assert_eq!(
            sniff_image_format(b"GIF89a..."),
            Some(ImageFormat {
                ext: "gif",
                mime: "image/gif",
            })
        );
        assert_eq!(
            sniff_image_format(b"RIFF\x12\x00\x00\x00WEBP"),
            Some(ImageFormat {
                ext: "webp",
                mime: "image/webp",
            })
        );
        assert_eq!(
            sniff_image_format(&[0xFF, 0xD8, 0xFF, 0xE0]),
            Some(ImageFormat {
                ext: "jpg",
                mime: "image/jpeg",
            })
        );
        assert_eq!(sniff_image_format(b"<svg></svg>"), None);
    }

    #[test]
    fn base64_roundtrip_handles_data_url_prefix_and_padding() {
        let sample = b"tonznook-skin-\x00\x89PNG\xff";
        let encoded = encode_base64(sample);
        assert_eq!(decode_base64(&encoded).unwrap(), sample);
        let prefixed = format!("data:image/png;base64,{encoded}");
        assert_eq!(decode_base64(&prefixed).unwrap(), sample);
        assert!(decode_base64("abc").is_err());
    }
}
