use std::{
    fs,
    io::Read,
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use sha2::{Digest, Sha256};

use super::{Document, Kind, Source, Track};

const VERSION: u32 = 5;
const LIMIT: u64 = 3 * 1024 * 1024;
const CAPACITY: usize = 128;
const DAY: u64 = 86_400;

#[derive(Clone)]
pub(super) struct EntryPath(PathBuf);

pub(super) struct Entry {
    stamp: u64,
    pub document: Document,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

impl Entry {
    pub fn is_fresh(&self) -> bool {
        if self.stamp > now().saturating_add(DAY) {
            return false;
        }
        match self.document.kind {
            Kind::Synced | Kind::Instrumental => true,
            Kind::Plain => now().saturating_sub(self.stamp) < 30 * DAY,
            Kind::Missing => now().saturating_sub(self.stamp) < 3 * DAY,
            Kind::Unavailable => false,
        }
    }
}

impl EntryPath {
    pub fn new(root: PathBuf, track: &Track, sources: &[Source]) -> Option<Self> {
        let signature = serde_json::to_vec(&(VERSION, track, sources)).ok()?;
        let key = format!("{:x}", Sha256::digest(signature));
        Some(Self(
            root.join("lyrics")
                .join("cache")
                .join(format!("{key}.json")),
        ))
    }

    pub fn read(&self) -> Option<Entry> {
        let mut bytes = Vec::new();
        fs::File::open(&self.0)
            .ok()?
            .take(LIMIT + 1)
            .read_to_end(&mut bytes)
            .ok()?;
        if bytes.len() as u64 > LIMIT {
            return None;
        }
        let (version, stamp, document): (u32, u64, Document) =
            serde_json::from_slice(&bytes).ok()?;
        (version == VERSION).then_some(Entry { stamp, document })
    }

    pub fn write(&self, document: &Document) {
        if document.kind == Kind::Unavailable {
            return;
        }
        let Some(parent) = self.0.parent() else {
            return;
        };
        let Ok(bytes) = serde_json::to_vec(&(VERSION, now(), document)) else {
            return;
        };
        if bytes.len() as u64 > LIMIT || fs::create_dir_all(parent).is_err() {
            return;
        }
        let temp = self.0.with_extension("partial");
        if fs::write(&temp, bytes)
            .and_then(|_| fs::rename(&temp, &self.0))
            .is_err()
        {
            let _ = fs::remove_file(&temp);
            return;
        }
        let Ok(entries) = fs::read_dir(parent) else {
            return;
        };
        let mut existing: Vec<_> = entries
            .flatten()
            .filter_map(|entry| {
                let path = entry.path();
                if path == self.0 || path.extension().and_then(|ext| ext.to_str()) != Some("json") {
                    return None;
                }
                let meta = entry.metadata().ok()?;
                meta.is_file()
                    .then(|| (meta.modified().unwrap_or(UNIX_EPOCH + Duration::ZERO), path))
            })
            .collect();
        if existing.len() >= CAPACITY {
            existing.sort_unstable();
            let excess = existing.len() + 1 - CAPACITY;
            for (_, path) in existing.into_iter().take(excess) {
                let _ = fs::remove_file(path);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_plain_and_negative_entries_expire() {
        for (kind, ttl) in [(Kind::Plain, 30 * DAY), (Kind::Missing, 3 * DAY)] {
            let entry = Entry {
                stamp: now() - ttl,
                document: Document::empty(None, kind),
            };
            assert!(!entry.is_fresh());
            let fresh = Entry {
                stamp: now(),
                ..entry
            };
            assert!(fresh.is_fresh());
        }
    }

    #[test]
    fn cache_handles_round_trip_corruption_and_source_order() {
        let root =
            std::env::temp_dir().join(format!("tonznook-lyrics-cache-{}", std::process::id()));
        let track = Track {
            title: "cache test".into(),
            artist: "artist".into(),
            album: "".into(),
            duration_ms: None,
            browser: false,
        };
        let path = EntryPath::new(root, &track, &[Source::Lrclib, Source::Kugou]).unwrap();
        let reverse = EntryPath::new(
            path.0.ancestors().nth(3).unwrap().to_path_buf(),
            &track,
            &[Source::Kugou, Source::Lrclib],
        )
        .unwrap();
        assert_ne!(path.0, reverse.0);
        path.write(&Document::empty(None, Kind::Instrumental));
        assert_eq!(path.read().unwrap().document.kind, Kind::Instrumental);
        fs::write(&path.0, b"broken").unwrap();
        assert!(path.read().is_none());
        fs::remove_file(path.0).unwrap();
    }
}
