use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use base64::Engine;
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use tauri::async_runtime::{self, JoinHandle};
use tokio::task::AbortHandle;

use super::{
    Document, Kind, Source, Track, lrc,
    lrclib::{self, LrclibRecord, TrackQuery},
};

const MAX_RESPONSE: usize = 2 * 1024 * 1024;
const USER_AGENT: &str = concat!("Tonznook/", env!("CARGO_PKG_VERSION"));
const LRCLIB: &str = "https://lrclib.net/api";
const KUGOU: &str = "https://lyrics.kugou.com";
const NETEASE: &str = "https://music.163.com/api";
const LRCLIB_INLINE_BACKOFF: Duration = Duration::from_secs(10);

pub struct Resolver {
    client: Result<Client, reqwest::Error>,
    retry_after: Mutex<HashMap<Source, Instant>>,
    lrclib_next: Mutex<Option<Instant>>,
    cache_write: Arc<Mutex<()>>,
    job: Mutex<LookupJob>,
}

#[derive(Default)]
struct LookupJob {
    latest: u64,
    abort: Option<AbortHandle>,
}

impl Default for Resolver {
    fn default() -> Self {
        Self {
            client: Client::builder()
                .timeout(Duration::from_secs(5))
                .connect_timeout(Duration::from_secs(3))
                .redirect(reqwest::redirect::Policy::none())
                .user_agent(USER_AGENT)
                .build(),
            retry_after: Mutex::default(),
            lrclib_next: Mutex::default(),
            cache_write: Arc::default(),
            job: Mutex::default(),
        }
    }
}

type Outcome = Result<Option<Document>, Unavailable>;
struct Unavailable(Option<Duration>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookupResult {
    #[serde(flatten)]
    document: Document,
    #[serde(skip_serializing_if = "Option::is_none")]
    retry_after_ms: Option<u64>,
}

impl From<Document> for LookupResult {
    fn from(document: Document) -> Self {
        Self {
            document,
            retry_after_ms: None,
        }
    }
}

async fn resolve<F, Fut>(sources: &[Source], mut fetch: F) -> (Document, Option<Duration>)
where
    F: FnMut(Source) -> Fut,
    Fut: Future<Output = Outcome>,
{
    let mut tried = Vec::new();
    let mut retry = None;
    let mut instrumental = None;
    for &source in sources {
        if tried.contains(&source) {
            continue;
        }
        tried.push(source);
        match fetch(source).await {
            Ok(Some(doc)) if has_lyrics(&doc) => return (doc, retry),
            Ok(Some(doc)) if doc.kind == Kind::Instrumental => {
                instrumental.get_or_insert(doc);
            }
            Ok(_) => {}
            Err(Unavailable(delay)) => {
                retry = retry.max(Some(delay.unwrap_or(Duration::ZERO)));
            }
        }
    }
    (
        if retry.is_some() {
            Document::empty(None, Kind::Unavailable)
        } else {
            instrumental.unwrap_or_else(|| Document::empty(None, Kind::Missing))
        },
        retry,
    )
}

fn has_lyrics(doc: &Document) -> bool {
    matches!(doc.kind, Kind::Synced | Kind::Plain)
        && doc.lines.iter().any(|line| !line.text.trim().is_empty())
}

impl Resolver {
    pub(super) fn start_lookup(
        &self,
        request_id: u64,
        lookup: impl Future<Output = LookupResult> + Send + 'static,
    ) -> Result<JoinHandle<LookupResult>, String> {
        let mut job = self.job.lock().unwrap_or_else(|e| e.into_inner());
        if request_id <= job.latest {
            return Err("Lyrics lookup superseded".into());
        }
        if let Some(old) = job.abort.take() {
            old.abort();
        }
        let handle = async_runtime::spawn(lookup);
        *job = LookupJob {
            latest: request_id,
            abort: Some(handle.inner().abort_handle()),
        };
        Ok(handle)
    }

    pub(super) fn cancel_lookup(&self, request_id: u64) {
        let mut job = self.job.lock().unwrap_or_else(|e| e.into_inner());
        if request_id >= job.latest {
            job.latest = request_id;
            if let Some(handle) = job.abort.take() {
                handle.abort();
            }
        }
    }

    pub(super) fn finish_lookup(&self, request_id: u64) {
        let mut job = self.job.lock().unwrap_or_else(|e| e.into_inner());
        if request_id == job.latest {
            job.abort = None;
        }
    }

    pub(super) async fn lookup_cached(
        &self,
        track: &Track,
        sources: &[Source],
        cache: Option<super::cache::EntryPath>,
    ) -> LookupResult {
        let read_from = cache.clone();
        let stored =
            tauri::async_runtime::spawn_blocking(move || read_from.and_then(|path| path.read()))
                .await
                .ok()
                .flatten();
        if stored.as_ref().is_some_and(|entry| entry.is_fresh()) {
            return stored.unwrap().document.into();
        }
        let (result, retry) = resolve(sources, |source| self.fetch(track, source)).await;
        if result.kind == Kind::Unavailable {
            if let Some(entry) = stored.filter(|entry| {
                matches!(
                    entry.document.kind,
                    Kind::Plain | Kind::Synced | Kind::Instrumental
                )
            }) {
                return entry.document.into();
            }
            return LookupResult {
                document: result,
                retry_after_ms: retry.map(|delay| delay.as_millis() as u64 + 1),
            };
        }
        // A fallback found during an outage must not become the permanent winner.
        if retry.is_none()
            && let Some(cache) = cache
        {
            let writer = Arc::clone(&self.cache_write);
            return tauri::async_runtime::spawn_blocking(move || {
                let _guard = writer.lock().unwrap_or_else(|e| e.into_inner());
                cache.write(&result);
                result
            })
            .await
            .unwrap_or_else(|_| Document::empty(None, Kind::Unavailable))
            .into();
        }
        result.into()
    }

    async fn fetch(&self, track: &Track, source: Source) -> Outcome {
        if let Some(delay) = self
            .retry_after
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&source)
            .and_then(|until| until.checked_duration_since(Instant::now()))
        {
            return Err(Unavailable(Some(delay)));
        }
        let client = self.client.as_ref().map_err(|_| Unavailable(None))?;
        let mut partial_retry = None;
        let result = match source {
            Source::Lrclib => self.lrclib(client, LRCLIB, track, &mut partial_retry).await,
            Source::Kugou => fallback_provider(client, KUGOU, track, source).await,
            Source::Netease => fallback_provider(client, NETEASE, track, source).await,
        };
        let cooldown = match &result {
            Err(Unavailable(delay)) => Some(delay.unwrap_or(Duration::from_secs(15))),
            _ => partial_retry,
        };
        if let Some(delay) = cooldown {
            self.retry_after
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(source, Instant::now() + delay);
        }
        result.map_err(|_| Unavailable(cooldown))
    }
}

pub async fn read_bounded(mut response: Response, limit: usize) -> Result<Vec<u8>, String> {
    if response.content_length().is_some_and(|n| n > limit as u64) {
        return Err("Response exceeds the size limit".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if chunk.len() > limit.saturating_sub(body.len()) {
            return Err("Response exceeds the size limit".into());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn retry_delay(response: &Response) -> Option<Duration> {
    let header = response
        .headers()
        .get(reqwest::header::RETRY_AFTER)?
        .to_str()
        .ok()?;
    let delay = header
        .parse::<u64>()
        .ok()
        .map(Duration::from_secs)
        .or_else(|| {
            httpdate::parse_http_date(header)
                .ok()
                .map(|at| at.duration_since(SystemTime::now()).unwrap_or_default())
        })?;
    Some(delay.min(Duration::from_secs(15 * 60)))
}

async fn json<T: DeserializeOwned>(request: RequestBuilder) -> Result<Option<T>, Unavailable> {
    let response = request.send().await.map_err(|_| Unavailable(None))?;
    decode_json(response).await
}

async fn decode_json<T: DeserializeOwned>(response: Response) -> Result<Option<T>, Unavailable> {
    match response.status() {
        StatusCode::NOT_FOUND => return Ok(None),
        StatusCode::TOO_MANY_REQUESTS | StatusCode::SERVICE_UNAVAILABLE => {
            let delay = retry_delay(&response).or_else(|| {
                (response.status() == StatusCode::TOO_MANY_REQUESTS)
                    .then_some(Duration::from_secs(60))
            });
            return Err(Unavailable(delay));
        }
        status if !status.is_success() => return Err(Unavailable(None)),
        _ => {}
    }
    let body = read_bounded(response, MAX_RESPONSE)
        .await
        .map_err(|_| Unavailable(None))?;
    serde_json::from_slice(&body)
        .map(Some)
        .map_err(|_| Unavailable(None))
}

fn normalize(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn matches(track: &Track, title: &str, artist: &str, album: &str, duration: Option<u64>) -> bool {
    if normalize(&track.title) != normalize(title)
        || (!track.artist.trim().is_empty() && normalize(&track.artist) != normalize(artist))
    {
        return false;
    }
    let same_album =
        !album.is_empty() && !track.album.is_empty() && normalize(&track.album) == normalize(album);
    if !album.is_empty() && !track.album.is_empty() && !same_album {
        return false;
    }
    match (track.duration_ms, duration) {
        (Some(expected), Some(found)) => expected.abs_diff(found) <= 5000,
        _ => same_album || (!title.trim().is_empty() && !artist.trim().is_empty()),
    }
}

fn lookup_query(track: &Track) -> TrackQuery {
    lrclib::normalize_query(&TrackQuery {
        title: track.title.clone(),
        artist: track.artist.clone(),
        album: track.album.clone(),
        duration_s: track
            .duration_ms
            .map_or(0, |ms| (ms as f64 / 1000.0).round() as u32),
    })
}

fn fallback_tracks(track: &Track) -> Vec<Track> {
    let query = lookup_query(track);
    let guesses = if track.browser {
        lrclib::title_guesses(&query)
    } else {
        Vec::new()
    };
    let mut tracks = Vec::new();
    for (index, query) in std::iter::once(query).chain(guesses).enumerate() {
        if query.title.is_empty() {
            continue;
        }
        let candidate = Track {
            title: query.title,
            artist: if index == 0 {
                query.artist
            } else {
                lrclib::primary_artist(&query.artist)
            },
            album: query.album,
            ..track.clone()
        };
        if !tracks.contains(&candidate) {
            tracks.push(candidate);
        }
    }
    if !tracks.contains(track) {
        tracks.push(track.clone());
    }
    tracks
}

async fn fallback_provider(client: &Client, base: &str, track: &Track, source: Source) -> Outcome {
    let mut instrumental = None;
    for variant in fallback_tracks(track) {
        let result = match source {
            Source::Kugou => kugou(client, base, &variant).await,
            Source::Netease => netease(client, base, &variant).await,
            Source::Lrclib => unreachable!("LRCLIB uses its own lookup pipeline"),
        };
        if let Some(doc) = result? {
            if has_lyrics(&doc) {
                return Ok(Some(doc));
            }
            if doc.kind == Kind::Instrumental {
                instrumental.get_or_insert(doc);
            }
        }
    }
    Ok(instrumental)
}

impl Resolver {
    async fn lrclib_response(&self, request: RequestBuilder) -> Result<Response, Unavailable> {
        let repeat = request.try_clone();
        let response = self.send_lrclib(request).await?;
        if response.status() == StatusCode::TOO_MANY_REQUESTS
            && let Some(delay) =
                retry_delay(&response).filter(|delay| *delay <= LRCLIB_INLINE_BACKOFF)
            && let Some(repeat) = repeat
        {
            self.retry_after
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(Source::Lrclib, Instant::now() + delay);
            drop(response);
            tokio::time::sleep(delay).await;
            return self.send_lrclib(repeat).await;
        }
        Ok(response)
    }

    async fn send_lrclib(&self, request: RequestBuilder) -> Result<Response, Unavailable> {
        loop {
            let delay = {
                let mut next = self.lrclib_next.lock().unwrap_or_else(|e| e.into_inner());
                let now = Instant::now();
                match *next {
                    Some(until) if until > now => until - now,
                    _ => {
                        *next = Some(now + Duration::from_secs(1));
                        break;
                    }
                }
            };
            tokio::time::sleep(delay).await;
        }
        let response = request.send().await;
        let mut next = self.lrclib_next.lock().unwrap_or_else(|e| e.into_inner());
        *next = Some(Instant::now() + Duration::from_secs(1));
        response.map_err(|_| Unavailable(None))
    }

    async fn lrclib(
        &self,
        client: &Client,
        base: &str,
        track: &Track,
        partial_retry: &mut Option<Duration>,
    ) -> Outcome {
        let query = lookup_query(track);
        if query.title.is_empty() {
            return Ok(None);
        }
        let mut plain = None;
        let mut failure = None;
        if !query.artist.is_empty() {
            let mut albums = vec![query.album.as_str()];
            if !query.album.is_empty() {
                albums.push("");
            }
            for album in albums {
                let mut request = client.get(format!("{base}/get")).query(&[
                    ("track_name", query.title.as_str()),
                    ("artist_name", query.artist.as_str()),
                    ("album_name", album),
                ]);
                if query.duration_s > 0 {
                    request = request.query(&[("duration", query.duration_s)]);
                }
                let response = self.lrclib_response(request).await?;
                let status = response.status();
                if matches!(
                    status,
                    StatusCode::BAD_REQUEST | StatusCode::UNPROCESSABLE_ENTITY
                ) {
                    break;
                }
                if status.is_server_error() && retry_delay(&response).is_none() {
                    failure = Some(Unavailable(None));
                    break;
                }
                match decode_json::<LrclibRecord>(response).await {
                    Ok(Some(entry)) => {
                        if entry.complete() {
                            return Ok(entry.document(query.duration_s));
                        }
                        if let Some(doc) = entry.document(query.duration_s) {
                            plain.get_or_insert(doc);
                        }
                    }
                    Ok(None) => {}
                    Err(error) => {
                        failure = Some(error);
                        break;
                    }
                }
            }
        }
        if failure.as_ref().is_none_or(|error| error.0.is_none()) {
            let mut searches = vec![query.clone()];
            if track.browser {
                searches.extend(lrclib::title_guesses(&query));
            }
            for search in searches {
                let artist = lrclib::primary_artist(&search.artist);
                let mut request = client
                    .get(format!("{base}/search"))
                    .query(&[("track_name", &search.title)]);
                if !artist.is_empty() {
                    request = request.query(&[("artist_name", artist)]);
                }
                let response = self.lrclib_response(request).await?;
                if matches!(
                    response.status(),
                    StatusCode::BAD_REQUEST | StatusCode::UNPROCESSABLE_ENTITY
                ) {
                    continue;
                }
                match decode_json::<Vec<LrclibRecord>>(response).await {
                    Ok(entries) => {
                        let entries = entries.unwrap_or_default();
                        if let Some(entry) = lrclib::best_match(&entries, &search) {
                            if entry.complete() {
                                return Ok(entry.document(search.duration_s));
                            }
                            if let Some(doc) = entry.document(search.duration_s) {
                                plain.get_or_insert(doc);
                            }
                        }
                    }
                    Err(error) => {
                        let throttled = error.0.is_some();
                        failure = Some(error);
                        if throttled {
                            break;
                        }
                    }
                }
            }
        }
        match (plain, failure) {
            (Some(doc), failure) => {
                *partial_retry = failure.map(|err| err.0.unwrap_or(Duration::from_secs(15)));
                Ok(Some(doc))
            }
            (None, Some(error)) => Err(error),
            (None, None) => Ok(None),
        }
    }
}

#[derive(Deserialize)]
struct KugouSearch {
    candidates: Option<Vec<KugouCandidate>>,
}

#[derive(Deserialize)]
struct KugouCandidate {
    id: String,
    accesskey: String,
    song: String,
    singer: String,
    duration: Option<u64>,
}

#[derive(Deserialize)]
struct KugouDownload {
    content: Option<String>,
}

async fn kugou(client: &Client, base: &str, track: &Track) -> Outcome {
    let keyword = if track.artist.trim().is_empty() {
        track.title.clone()
    } else {
        format!("{} - {}", track.artist, track.title)
    };
    let duration = track.duration_ms.unwrap_or(0).to_string();
    let Some(result) = json::<KugouSearch>(client.get(format!("{base}/search")).query(&[
        ("ver", "1"),
        ("man", "yes"),
        ("client", "pc"),
        ("keyword", &keyword),
        ("duration", &duration),
    ]))
    .await?
    else {
        return Ok(None);
    };
    let mut plain = None;
    for candidate in result
        .candidates
        .unwrap_or_default()
        .into_iter()
        .filter(|c| {
            !c.id.is_empty()
                && !c.accesskey.is_empty()
                && matches(track, &c.song, &c.singer, "", c.duration)
        })
        .take(3)
    {
        let result = json::<KugouDownload>(client.get(format!("{base}/download")).query(&[
            ("ver", "1"),
            ("client", "pc"),
            ("id", &candidate.id),
            ("accesskey", &candidate.accesskey),
            ("fmt", "lrc"),
            ("charset", "utf8"),
        ]))
        .await?;
        if let Some(content) = result.and_then(|r| r.content) {
            let raw = base64::engine::general_purpose::STANDARD
                .decode(content)
                .map_err(|_| Unavailable(None))?;
            let raw = std::str::from_utf8(&raw).map_err(|_| Unavailable(None))?;
            if let Some(doc) = lrc::synced(Source::Kugou, raw) {
                return Ok(Some(doc));
            }
            if plain.is_none() && !raw.lines().any(|line| line.starts_with('[')) {
                plain = lrc::plain(Source::Kugou, raw);
            }
        }
    }
    Ok(plain)
}

#[derive(Deserialize)]
struct NeteaseSearch {
    result: Option<NeteaseSearchResult>,
}

#[derive(Deserialize)]
struct NeteaseSearchResult {
    songs: Option<Vec<NeteaseSong>>,
}

#[derive(Deserialize)]
struct Name {
    name: String,
}

#[derive(Deserialize)]
struct NeteaseSong {
    id: u64,
    name: String,
    #[serde(alias = "dt")]
    duration: Option<u64>,
    #[serde(alias = "ar")]
    artists: Vec<Name>,
    #[serde(alias = "al")]
    album: Option<Name>,
}

#[derive(Deserialize)]
struct NeteaseLyric {
    code: u16,
    lrc: Option<NeteaseLrc>,
    #[serde(default)]
    pure_music: bool,
}

#[derive(Deserialize)]
struct NeteaseLrc {
    lyric: String,
}

fn netease_document(payload: NeteaseLyric) -> Outcome {
    if payload.code != 200 {
        return Err(Unavailable(None));
    }
    if payload.pure_music {
        return Ok(Some(Document::empty(
            Some(Source::Netease),
            Kind::Instrumental,
        )));
    }
    Ok(payload.lrc.and_then(|lrc| {
        lrc::synced(Source::Netease, &lrc.lyric).or_else(|| {
            (!lrc.lyric.lines().any(|line| line.starts_with('[')))
                .then(|| lrc::plain(Source::Netease, &lrc.lyric))
                .flatten()
        })
    }))
}

async fn netease(client: &Client, base: &str, track: &Track) -> Outcome {
    let term = format!("{} {}", track.title, track.artist);
    let Some(songs) = json::<NeteaseSearch>(client.get(format!("{base}/search/get")).query(&[
        ("s", &term[..]),
        ("type", "1"),
        ("limit", "20"),
    ]))
    .await?
    .and_then(|data| data.result)
    .and_then(|result| result.songs) else {
        return Ok(None);
    };
    let mut plain = None;
    let mut instrumental = None;
    for song in songs
        .into_iter()
        .filter(|song| {
            let album = song.album.as_ref().map_or("", |a| a.name.as_str());
            let artists: Vec<_> = song
                .artists
                .iter()
                .map(|artist| artist.name.as_str())
                .collect();
            [", ", " & ", " / "].into_iter().any(|separator| {
                matches(
                    track,
                    &song.name,
                    &artists.join(separator),
                    album,
                    song.duration,
                )
            })
        })
        .take(3)
    {
        let id = song.id.to_string();
        if let Some(payload) =
            json::<NeteaseLyric>(client.get(format!("{base}/song/lyric")).query(&[
                ("id", &id[..]),
                ("lv", "1"),
                ("kv", "0"),
                ("tv", "0"),
            ]))
            .await?
            && let Some(doc) = netease_document(payload)?
        {
            match doc.kind {
                Kind::Synced => return Ok(Some(doc)),
                Kind::Plain => {
                    plain.get_or_insert(doc);
                }
                Kind::Instrumental => {
                    instrumental.get_or_insert(doc);
                }
                _ => {}
            }
        }
    }
    Ok(plain.or(instrumental))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track() -> Track {
        Track {
            title: "Quiet Windows".into(),
            artist: "Tonznook Studio".into(),
            album: "Night".into(),
            duration_ms: Some(42_000),
            browser: false,
        }
    }

    #[test]
    fn rejects_wrong_recording_and_malformed_payloads() {
        let target = track();
        assert!(matches(
            &target,
            "Quiet Windows",
            "Tonznook Studio",
            "Night",
            Some(46_999)
        ));
        assert!(!matches(
            &target,
            "Quiet Windows (Live)",
            "Tonznook Studio",
            "Night",
            Some(42_000)
        ));
        assert!(!matches(
            &target,
            "Quiet Windows",
            "Tonznook Studio",
            "Night",
            Some(47_001)
        ));
        assert!(!matches(
            &target,
            "Quiet Windows",
            "Tonznook Studio",
            "Live",
            Some(42_000)
        ));
        assert!(serde_json::from_str::<NeteaseLyric>("[]").is_err());
    }

    #[test]
    fn keeps_first_usable_source_and_preserves_cooldown_on_failures() {
        let order = [Source::Lrclib, Source::Kugou, Source::Netease];
        let (doc, _) = tauri::async_runtime::block_on(resolve(&order, |source| {
            std::future::ready(match source {
                Source::Lrclib => Ok(lrc::plain(source, "A plain line")),
                Source::Kugou => Err(Unavailable(Some(Duration::from_secs(2)))),
                Source::Netease => Ok(lrc::synced(source, "[00:01.10]A timed line")),
            })
        }));
        assert_eq!(doc.source, Some(Source::Lrclib));
        assert_eq!(doc.kind, Kind::Plain);
        let (doc, retry) = tauri::async_runtime::block_on(resolve(&order, |source| {
            std::future::ready(match source {
                Source::Lrclib => Ok(None),
                Source::Kugou => Err(Unavailable(Some(Duration::from_secs(65)))),
                Source::Netease => Ok(lrc::synced(source, "[00:01.10]A timed line")),
            })
        }));
        assert_eq!(doc.source, Some(Source::Netease));
        assert_eq!(doc.kind, Kind::Synced);
        assert_eq!(retry, Some(Duration::from_secs(65)));
        let (doc, _) = tauri::async_runtime::block_on(resolve(&[], |_| {
            std::future::ready(Err(Unavailable(None)))
        }));
        assert_eq!(doc.kind, Kind::Missing);
    }

    #[test]
    fn instrumental_and_empty_results_allow_fallback_and_transient_failures_retry() {
        let sources = [Source::Lrclib, Source::Kugou, Source::Netease];
        let (doc, _) = async_runtime::block_on(resolve(&sources, |source| {
            std::future::ready(Ok(match source {
                Source::Lrclib => Some(Document::empty(Some(source), Kind::Instrumental)),
                Source::Kugou => Some(Document::empty(Some(source), Kind::Synced)),
                Source::Netease => lrc::plain(source, "A valid lyric"),
            }))
        }));
        assert_eq!(doc.source, Some(Source::Netease));
        assert_eq!(doc.kind, Kind::Plain);

        let (doc, _) = async_runtime::block_on(resolve(&sources, |source| {
            std::future::ready(Ok((source == Source::Lrclib)
                .then(|| Document::empty(Some(source), Kind::Instrumental))))
        }));
        assert_eq!(doc.source, Some(Source::Lrclib));
        assert_eq!(doc.kind, Kind::Instrumental);

        let delay = Duration::from_secs(60);
        let (doc, retry) = async_runtime::block_on(resolve(&sources, |source| {
            std::future::ready(match source {
                Source::Lrclib => Ok(Some(Document::empty(Some(source), Kind::Instrumental))),
                Source::Kugou => Err(Unavailable(Some(delay))),
                Source::Netease => Ok(None),
            })
        }));
        assert_eq!(doc.kind, Kind::Unavailable);
        assert_eq!(retry, Some(delay));
    }

    #[test]
    fn browser_fallback_queries_preserve_duration_and_recover_the_primary_artist() {
        let input = Track {
            title: "Runaway Baby - Bruno Mars / Myth0King ver. (Cover)".into(),
            artist: "Myth0King".into(),
            album: String::new(),
            duration_ms: Some(146_581),
            browser: true,
        };
        let variants = fallback_tracks(&input);
        assert!(variants.contains(&input));
        assert!(variants.iter().any(|variant| {
            variant.title == "Runaway Baby"
                && variant.artist == "Bruno Mars"
                && variant.duration_ms == input.duration_ms
        }));
        let native = Track {
            browser: false,
            ..input
        };
        assert!(
            !fallback_tracks(&native)
                .iter()
                .any(|variant| variant.title == "Runaway Baby")
        );
    }

    #[test]
    fn browser_lookup_falls_through_actual_provider_requests_when_no_lines_are_available() {
        use std::io::{BufRead, BufReader, Write};
        use std::net::TcpListener;

        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let responses = [
                (
                    "/lrclib/get?",
                    "",
                    "429 Too Many Requests\r\nRetry-After: 0",
                    "{}",
                ),
                ("/lrclib/get?", "", "200 OK", r#"{"instrumental":true}"#),
                ("/kugou/search?", "Myth0King", "200 OK", "{}"),
                ("/kugou/search?", "", "200 OK", "{}"),
                (
                    "/kugou/search?",
                    "keyword=Bruno+Mars+-+Runaway+Baby",
                    "200 OK",
                    r#"{"candidates":[{"id":"7","accesskey":"key","song":"Runaway Baby","singer":"Bruno Mars","duration":148000}]}"#,
                ),
                ("/kugou/download?", "id=7", "200 OK", r#"{"content":""}"#),
                ("/netease/search/get?", "Myth0King", "200 OK", "{}"),
                ("/netease/search/get?", "", "200 OK", "{}"),
                (
                    "/netease/search/get?",
                    "s=Runaway+Baby+Bruno+Mars",
                    "200 OK",
                    r#"{"result":{"songs":[{"id":13,"name":"Runaway Baby","duration":148000,"artists":[{"name":"Bruno Mars"}]}]}}"#,
                ),
                (
                    "/netease/song/lyric?",
                    "id=13",
                    "200 OK",
                    r#"{"code":200,"lrc":{"lyric":"[00:02]A valid lyric"}}"#,
                ),
            ];
            for (path, query, status, body) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(3)))
                    .unwrap();
                let mut reader = BufReader::new(&stream);
                let mut request = String::new();
                reader.read_line(&mut request).unwrap();
                assert!(
                    request.starts_with(&format!("GET {path}")) && request.contains(query),
                    "{request}"
                );
                let mut line = String::new();
                loop {
                    line.clear();
                    if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" {
                        break;
                    }
                }
                write!(
                    stream,
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });

        let track = Track {
            title: "Runaway Baby - Bruno Mars / Myth0King ver. (Cover)".into(),
            artist: "Myth0King".into(),
            album: String::new(),
            duration_ms: Some(146_581),
            browser: true,
        };
        let client = Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(3))
            .build()
            .unwrap();
        let resolver = Resolver::default();
        let sources = [Source::Lrclib, Source::Kugou, Source::Netease];
        let (doc, retry) = async_runtime::block_on(resolve(&sources, |source| {
            let (resolver, client, base, track) = (&resolver, &client, &base, &track);
            async move {
                match source {
                    Source::Lrclib => {
                        resolver
                            .lrclib(client, &format!("{base}/lrclib"), track, &mut None)
                            .await
                    }
                    Source::Kugou => {
                        fallback_provider(client, &format!("{base}/kugou"), track, source).await
                    }
                    Source::Netease => {
                        fallback_provider(client, &format!("{base}/netease"), track, source).await
                    }
                }
            }
        }));
        assert_eq!(doc.kind, Kind::Synced);
        assert_eq!(doc.source, Some(Source::Netease));
        assert_eq!(retry, None);
        server.join().unwrap();
    }

    #[test]
    fn request_timeout_is_unavailable_and_uses_the_next_source() {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let client = Client::builder()
            .no_proxy()
            .timeout(Duration::from_millis(100))
            .build()
            .unwrap();
        let (doc, _) =
            tauri::async_runtime::block_on(resolve(&[Source::Lrclib, Source::Kugou], |source| {
                let request = client.get(&url);
                async move {
                    if source == Source::Lrclib {
                        return json::<serde_json::Value>(request).await.map(|_| None);
                    }
                    Ok(lrc::synced(source, "[00:00.00]Fallback"))
                }
            }));
        assert_eq!(doc.source, Some(Source::Kugou));
        assert_eq!(doc.kind, Kind::Synced);
    }

    #[test]
    fn newer_lookup_cancels_the_old_job_and_ignores_late_cancellation() {
        tauri::async_runtime::block_on(async {
            let resolver = Resolver::default();
            let old = resolver.start_lookup(1, std::future::pending()).unwrap();
            let current = resolver
                .start_lookup(2, async { Document::empty(None, Kind::Missing).into() })
                .unwrap();
            resolver.cancel_lookup(1);
            assert!(old.await.is_err());
            assert_eq!(current.await.unwrap().document.kind, Kind::Missing);
            resolver.cancel_lookup(3);
            assert!(resolver.start_lookup(3, std::future::pending()).is_err());
        });
    }

    #[test]
    fn lrclib_searches_after_rejection_and_recovers_browser_titles() {
        use std::io::{BufRead, BufReader, Write};
        use std::net::TcpListener;

        for (exact_status, browser) in [
            ("400 Bad Request", false),
            ("422 Unprocessable Entity", false),
            ("", false),
            ("400 Bad Request", true),
        ] {
            let mut track = track();
            track.duration_ms = None;
            if browser {
                track.title = "Runaway Baby - Bruno Mars / Myth0King ver. (Cover)".into();
                track.artist = "Myth0King".into();
                track.album.clear();
                track.duration_ms = Some(146_581);
                track.browser = true;
            }
            if exact_status.is_empty() {
                track.artist.clear();
            }
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            let base = format!("http://{}", listener.local_addr().unwrap());
            let server = std::thread::spawn(move || {
                let result = r#"[{"trackName":"Quiet Windows","artistName":"Tonznook Studio","albumName":"Night","syncedLyrics":"[00:02]First\n[00:04]Second\n[00:06]Third\n[00:08]Fourth"}]"#;
                let mut responses = Vec::new();
                if !exact_status.is_empty() {
                    responses.push(("/get?", exact_status, "{}"));
                }
                if browser {
                    let cover_result = r#"[{"trackName":"Runaway Baby","artistName":"Bruno Mars","albumName":null,"duration":148,"syncedLyrics":"[00:02]One\n[00:04]Two\n[00:06]Three\n[00:08]Four"}]"#;
                    responses.push(("/search?", "200 OK", "[]"));
                    responses.push(("/search?", "200 OK", "[]"));
                    responses.push((
                        "/search?track_name=Runaway+Baby&artist_name=Bruno+Mars ",
                        "200 OK",
                        cover_result,
                    ));
                } else {
                    responses.push(("/search?", "200 OK", result));
                }
                for (path, status, body) in responses {
                    let (mut stream, _) = listener.accept().unwrap();
                    let mut reader = BufReader::new(&stream);
                    let mut request = String::new();
                    reader.read_line(&mut request).unwrap();
                    assert!(request.starts_with(&format!("GET {path}")), "{request}");
                    if exact_status.is_empty() {
                        assert!(!request.contains("artist_name="));
                    }
                    let mut header = String::new();
                    loop {
                        header.clear();
                        if reader.read_line(&mut header).unwrap() == 0 || header == "\r\n" {
                            break;
                        }
                    }
                    write!(
                        stream,
                        "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    ).unwrap();
                }
            });
            let client = Client::builder()
                .no_proxy()
                .timeout(Duration::from_secs(3))
                .build()
                .unwrap();
            let resolver = Resolver::default();
            let outcome =
                tauri::async_runtime::block_on(resolver.lrclib(&client, &base, &track, &mut None));
            assert!(
                outcome
                    .ok()
                    .flatten()
                    .is_some_and(|doc| doc.kind == Kind::Synced),
                "lookup did not return synced lyrics for {exact_status:?}, browser={browser}"
            );
            server.join().unwrap();
        }
    }

    #[test]
    fn provider_fixtures_decode_lrc_and_instrumental() {
        let kugou: KugouDownload = serde_json::from_value(serde_json::json!({
            "content": base64::engine::general_purpose::STANDARD.encode("[00:01.00]Fixture")
        }))
        .unwrap();
        let raw = base64::engine::general_purpose::STANDARD
            .decode(kugou.content.unwrap())
            .unwrap();
        assert_eq!(
            lrc::synced(Source::Kugou, std::str::from_utf8(&raw).unwrap())
                .unwrap()
                .kind,
            Kind::Synced
        );
        let netease = serde_json::from_str(r#"{"code":200,"pure_music":true}"#).unwrap();
        assert_eq!(
            netease_document(netease).ok().flatten().unwrap().kind,
            Kind::Instrumental
        );
        let lrclib: LrclibRecord = serde_json::from_str(r#"{"trackName":"Quiet Windows","artistName":"Tonznook Studio","duration":42,"plainLyrics":"First\nSecond\nThird\nFourth"}"#).unwrap();
        assert_eq!(lrclib.document(42).unwrap().kind, Kind::Plain);
    }
}
