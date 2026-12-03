use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};
use tokio::sync::Mutex;

use super::{providers::read_bounded, romanize::JaDict};

const FILE: &str = "ja-readings.dic.zst";
const RELEASE: &str = "https://github.com/lucacadalora/oyenza-studio/releases/download/addon-ja-1/ja-readings.dic.zst";
const SIZE: usize = 3_790_036;
const SHA256: &str = "4950e5e42a2a48ad50396304c6bfbb8f9a97b33947e147007943361d65d856c8";

#[derive(Default)]
pub struct Dictionary(Mutex<()>);

pub fn path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("lyrics").join(FILE))
        .map_err(|e| e.to_string())
}

fn verified(bytes: &[u8]) -> bool {
    bytes.len() == SIZE && format!("{:x}", Sha256::digest(bytes)) == SHA256
}

fn read(path: &Path) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take((SIZE + 1) as u64)
        .read_to_end(&mut bytes)
        .ok()?;
    verified(&bytes).then_some(bytes)
}

pub fn load(path: &Path) -> Option<JaDict> {
    JaDict::load(&read(path)?).ok()
}

fn install(destination: &Path, bytes: &[u8]) -> Result<(), String> {
    if !verified(bytes) {
        return Err("Japanese readings failed size or SHA-256 verification".into());
    }
    let mut temp = destination.to_path_buf();
    temp.set_extension("partial");
    std::fs::create_dir_all(
        destination
            .parent()
            .ok_or("Dictionary path has no parent")?,
    )
    .map_err(|e| e.to_string())?;
    let result = std::fs::write(&temp, bytes).and_then(|_| std::fs::rename(&temp, destination));
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn lyrics_dictionary_status(app: AppHandle) -> Result<bool, String> {
    let path = path(&app)?;
    tauri::async_runtime::spawn_blocking(move || read(&path).is_some())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn lyrics_dictionary_install(
    app: AppHandle,
    state: State<'_, Dictionary>,
) -> Result<(), String> {
    let _guard = state.0.lock().await;
    let path = path(&app)?;
    let client = reqwest::Client::builder()
        .user_agent(concat!("Tonznook/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            let url = attempt.url();
            if attempt.previous().len() <= 4
                && url.scheme() == "https"
                && matches!(
                    url.host_str(),
                    Some(
                        "github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                    )
                )
            {
                attempt.follow()
            } else {
                attempt.error("Unexpected redirect for Japanese readings")
            }
        }))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .get(RELEASE)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "Japanese readings download failed".to_owned())?;
    let bytes = read_bounded(response, SIZE).await?;
    tauri::async_runtime::spawn_blocking(move || install(&path, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn lyrics_dictionary_remove(
    app: AppHandle,
    state: State<'_, Dictionary>,
) -> Result<(), String> {
    let _guard = state.0.lock().await;
    let path = path(&app)?;
    tauri::async_runtime::spawn_blocking(move || match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires the verified addon-ja-1 release file"]
    fn addon_installs_replaces_loads_and_removes() {
        let bytes = std::fs::read(
            std::env::var_os("TONZNOOK_JA_TEST_DICTIONARY").expect("add-on fixture path"),
        )
        .unwrap();
        let root = std::env::temp_dir().join(format!(
            "tonznook-dictionary-release-{}",
            std::process::id()
        ));
        let target = root.join(FILE);
        install(&target, &bytes).unwrap();
        install(&target, &bytes).unwrap();
        let dict = load(&target).unwrap();
        let text = "君の名前を呼んだ夜";
        let pieces = dict.ruby(text);
        assert_eq!(
            pieces.iter().map(|p| p.text.as_str()).collect::<String>(),
            text
        );
        assert!(pieces.iter().any(|p| p.roman.contains("namae")));
        std::fs::remove_file(&target).unwrap();
        std::fs::remove_dir(root).unwrap();
        assert!(load(&target).is_none());
    }

    #[test]
    fn invalid_dictionary_never_creates_app_data() {
        let path = std::env::temp_dir()
            .join(format!("tonznook-dictionary-test-{}", std::process::id()))
            .join(FILE);
        assert!(install(&path, b"invalid").is_err());
        assert!(install(&path, &vec![0; SIZE]).is_err());
        assert!(!path.exists());
    }
}
