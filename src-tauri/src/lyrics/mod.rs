mod cache;
mod dictionary;
mod lrc;
mod lrclib;
#[cfg(windows)]
mod platform_win;
mod providers;
mod romanize;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

pub use dictionary::{
    Dictionary, lyrics_dictionary_install, lyrics_dictionary_remove, lyrics_dictionary_status,
};
use providers::LookupResult;
pub use providers::Resolver;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Lrclib,
    Kugou,
    Netease,
}

#[derive(Clone, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    title: String,
    artist: String,
    album: String,
    duration_ms: Option<u64>,
    #[serde(default)]
    browser: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Synced,
    Plain,
    Instrumental,
    Missing,
    Unavailable,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    id: usize,
    text: String,
    time_ms: Option<i64>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Document {
    source: Option<Source>,
    kind: Kind,
    lines: Vec<Line>,
}

impl Document {
    fn empty(source: Option<Source>, kind: Kind) -> Self {
        Self {
            source,
            kind,
            lines: Vec::new(),
        }
    }
}

#[tauri::command]
pub async fn lyrics_lookup(
    app: AppHandle,
    track: Track,
    sources: Vec<Source>,
    request_id: u64,
    resolver: State<'_, Resolver>,
) -> Result<LookupResult, String> {
    let sources: Vec<_> = [Source::Lrclib, Source::Kugou, Source::Netease]
        .into_iter()
        .filter(|source| sources.contains(source))
        .collect();
    let job = resolver.start_lookup(request_id, async move {
        if track.title.trim().is_empty()
            || [&track.title, &track.artist, &track.album]
                .iter()
                .any(|field| field.len() > 1024)
            || sources.is_empty()
        {
            return Document::empty(None, Kind::Missing).into();
        }
        let cache = app
            .path()
            .app_data_dir()
            .ok()
            .and_then(|root| cache::EntryPath::new(root, &track, &sources));
        app.state::<Resolver>()
            .lookup_cached(&track, &sources, cache)
            .await
    })?;
    let result = job.await;
    resolver.finish_lookup(request_id);
    result.map_err(|error| error.to_string())
}

#[tauri::command]
pub fn lyrics_cancel_lookup(request_id: u64, resolver: State<'_, Resolver>) {
    resolver.cancel_lookup(request_id);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pronunciation {
    pieces: Vec<Vec<romanize::Ruby>>,
    wants_dictionary: bool,
}

#[tauri::command]
pub async fn lyrics_pronounce(app: AppHandle, lines: Vec<String>) -> Result<Pronunciation, String> {
    if lines.len() > 2000 || lines.iter().map(String::len).sum::<usize>() > 2 * 1024 * 1024 {
        return Err("Lyrics exceed the pronunciation limit".into());
    }
    let path = dictionary::path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let pieces = pronounce(&lines, || dictionary::load(&path));
        let texts: Vec<_> = lines.iter().map(String::as_str).collect();
        let wants_dictionary = !path.exists()
            && romanize::song_script(&texts) == Some(romanize::Script::Japanese)
            && lines.iter().zip(&pieces).any(|(line, parts)| {
                if parts.is_empty() {
                    line.chars().any(romanize::is_han)
                } else {
                    parts.iter().any(|part| {
                        part.roman.is_empty() && part.text.chars().any(romanize::is_han)
                    })
                }
            });
        Pronunciation {
            pieces,
            wants_dictionary,
        }
    })
    .await
    .map_err(|e| e.to_string())
}

fn pronounce(
    lines: &[String],
    load: impl FnOnce() -> Option<romanize::JaDict> + Send,
) -> Vec<Vec<romanize::Ruby>> {
    #[cfg(windows)]
    use romanize::Script;
    let texts: Vec<_> = lines.iter().map(String::as_str).collect();
    let script = romanize::song_script(&texts);
    #[cfg(windows)]
    if script == Some(Script::Japanese) {
        // Keep ownership of the loader if the STA cannot initialize.
        let loader = std::sync::Mutex::new(Some(load));
        let read = || loader.lock().ok()?.take()?();
        if let Some(result) = platform_win::on_sta(|| {
            convert(
                &texts,
                script,
                |line| {
                    let (pieces, unread) = platform_win::japanese(line).ok()?;
                    (unread == 0
                        && pieces.iter().map(|p| p.text.as_str()).collect::<String>() == line)
                        .then_some(pieces)
                },
                read,
            )
        }) {
            return result;
        }
        return convert(&texts, script, |_| None, read);
    }
    convert(&texts, script, |_| None, load)
}

fn convert(
    texts: &[&str],
    script: Option<romanize::Script>,
    analyze: impl Fn(&str) -> Option<Vec<romanize::Ruby>>,
    load: impl FnOnce() -> Option<romanize::JaDict>,
) -> Vec<Vec<romanize::Ruby>> {
    use romanize::Script;
    let mut fallback = None;
    let mut load = Some(load);
    texts
        .iter()
        .map(|&line| {
            let pieces = match script {
                _ if !romanize::needs_roman(line) => Vec::new(),
                Some(Script::Korean) => romanize::korean_ruby(line),
                Some(Script::Chinese) => split_chinese(romanize::chinese_ruby(line)),
                Some(Script::Japanese) => analyze(line).unwrap_or_else(|| {
                    if line.chars().any(romanize::is_han)
                        && let Some(load) = load.take()
                    {
                        fallback = load();
                    }
                    fallback.as_ref().map_or_else(
                        || romanize::japanese_kana_ruby(line).unwrap_or_default(),
                        |dict: &romanize::JaDict| dict.ruby(line),
                    )
                }),
                None => Vec::new(),
            };
            if pieces.iter().any(|p| !p.roman.is_empty())
                && pieces.iter().map(|p| p.text.as_str()).collect::<String>() == line
            {
                pieces
            } else {
                Vec::new()
            }
        })
        .collect()
}

fn split_chinese(pieces: Vec<romanize::Ruby>) -> Vec<romanize::Ruby> {
    let mut result = Vec::new();
    for piece in pieces {
        let chars: Vec<_> = piece.text.chars().collect();
        let readings: Vec<_> = piece.roman.split_whitespace().collect();
        if chars.len() > 8 && chars.len() == readings.len() {
            result.extend(
                chars
                    .chunks(8)
                    .zip(readings.chunks(8))
                    .map(|(text, roman)| romanize::Ruby {
                        text: text.iter().collect(),
                        roman: roman.join(" "),
                    }),
            );
        } else {
            result.push(piece);
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn readings_round_trip_in_each_script_with_punctuation_and_latin() {
        for (original, reading) in [
            ("  ありがとう, friend! ", "arigatou"),
            ("你好， friend!", "nǐ hǎo"),
            ("고마워, friend!", "go ma wo"),
        ] {
            let pronounced = pronounce(&[original.into()], || None);
            assert_eq!(
                pronounced[0]
                    .iter()
                    .map(|p| p.text.as_str())
                    .collect::<String>(),
                original
            );
            assert!(
                pronounced[0].iter().any(|p| p.roman.contains(reading)),
                "{pronounced:?}"
            );
        }
    }
}
