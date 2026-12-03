use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State, WebviewWindow};

#[cfg(windows)]
mod applemusic_ui;
#[cfg(windows)]
mod artwork;
#[cfg(windows)]
mod nowplaying;
#[cfg(windows)]
mod platform_win;
#[cfg(windows)]
mod timeline;

#[cfg(windows)]
use {
    std::sync::{Arc, LazyLock, Mutex},
    std::time::{Instant, SystemTime, UNIX_EPOCH},
    tauri::Emitter,
    timeline::Timeline,
};

#[cfg(windows)]
static START: LazyLock<Instant> = LazyLock::new(Instant::now);

#[cfg(windows)]
fn mono() -> f64 {
    START.elapsed().as_secs_f64()
}

#[cfg(windows)]
fn filetime_now() -> i64 {
    const UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| {
            UNIX_EPOCH_TICKS.saturating_add((time.as_nanos() / 100) as i64)
        })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    session: u64,
    track_key: String,
    title: String,
    artist: String,
    album: String,
    app: String,
    app_id: String,
    browser: bool,
    lyric_lead_ms: u64,
    duration_ms: Option<u64>,
    position_ms: u64,
    playing: bool,
    rate: f64,
    controls: Controls,
    artwork: Option<Artwork>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Artwork {
    url: String,
    accent: String,
}

#[derive(Clone, Serialize)]
struct Controls {
    toggle: bool,
    next: bool,
    previous: bool,
    seek: bool,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase")]
pub enum Action {
    Toggle,
    Next,
    Previous,
    Seek { millis: u64 },
    Prepare,
}

#[derive(Serialize)]
pub struct Bootstrap {
    revision: u64,
    playback: Option<Snapshot>,
}

#[cfg(windows)]
#[derive(Clone, Debug, PartialEq)]
enum MediaCmd {
    PlayPause,
    Next,
    Prev,
    Seek(f64, Option<u64>),
    Prepare,
}

#[cfg(windows)]
struct MediaSession {
    chosen: u64,
    app_id: String,
    app_name: String,
    title: String,
    artist: String,
    album: String,
    art: Option<Artwork>,
    timeline: Timeline,
    can_prev: bool,
    can_next: bool,
    can_play_pause: bool,
    can_seek: bool,
    track_key: String,
}

#[cfg(windows)]
impl MediaSession {
    fn make_track_key(title: &str, artist: &str, album: &str) -> String {
        format!("{title}\u{1}{artist}\u{1}{album}")
    }
}

#[cfg(windows)]
enum AppEvent {
    Media(Option<MediaSession>),
    MediaTimeline {
        track_key: String,
        timeline: Timeline,
        seek: bool,
        seek_id: Option<u64>,
    },
    MediaArt {
        track_key: String,
        art: Option<Artwork>,
    },
}

#[cfg(windows)]
#[derive(Clone, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Update {
    Media {
        playback: Option<Snapshot>,
    },
    Timeline {
        session: u64,
        position_ms: u64,
        duration_ms: Option<u64>,
        playing: bool,
        rate: f64,
        seek: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        seek_id: Option<u64>,
    },
    Artwork {
        session: u64,
        artwork: Option<Artwork>,
    },
}

#[cfg(windows)]
#[derive(Clone, Serialize)]
struct MediaEvent {
    revision: u64,
    #[serde(flatten)]
    update: Update,
}

#[cfg(windows)]
#[derive(Default)]
struct Shared {
    revision: u64,
    chosen: Option<u64>,
    playback: Option<Snapshot>,
    timeline: Option<Timeline>,
}

#[cfg(windows)]
struct EventSink {
    state: Arc<Mutex<Shared>>,
    app: AppHandle,
}

#[cfg(windows)]
impl Snapshot {
    fn set_timeline(&mut self, value: Timeline) {
        self.position_ms = (value.position_at(mono()) * 1000.0).round() as u64;
        self.duration_ms = value
            .has_duration()
            .then(|| (value.duration_s * 1000.0).round() as u64);
        self.playing = value.playing;
        self.rate = value.rate;
    }
}

#[cfg(windows)]
impl EventSink {
    fn is_current(&self, session: u64, chosen: Option<u64>) -> bool {
        let state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        state.chosen == chosen
            && state
                .playback
                .as_ref()
                .is_some_and(|current| current.session == session)
    }

    fn send(&self, event: AppEvent) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let update = match event {
            AppEvent::Media(Some(media)) => {
                let same = state.playback.as_ref().filter(|old| {
                    state.chosen == Some(media.chosen) && old.track_key == media.track_key
                });
                let lead = (nowplaying::lyrics_lead_s(&media.app_id) * 1000.0).round() as u64;
                let mut snapshot = Snapshot {
                    session: same.map_or(state.revision + 1, |old| old.session),
                    track_key: media.track_key,
                    title: media.title,
                    artist: media.artist,
                    album: media.album,
                    app: media.app_name,
                    browser: nowplaying::is_browser(&media.app_id),
                    app_id: media.app_id,
                    lyric_lead_ms: lead,
                    duration_ms: None,
                    position_ms: 0,
                    playing: false,
                    rate: 1.0,
                    controls: Controls {
                        toggle: media.can_play_pause,
                        next: media.can_next,
                        previous: media.can_prev,
                        seek: media.can_seek,
                    },
                    artwork: media
                        .art
                        .or_else(|| same.and_then(|old| old.artwork.clone())),
                };
                snapshot.set_timeline(media.timeline);
                state.timeline = Some(media.timeline);
                state.chosen = Some(media.chosen);
                state.playback = Some(snapshot.clone());
                Update::Media {
                    playback: Some(snapshot),
                }
            }
            AppEvent::Media(None) => {
                state.chosen = None;
                state.timeline = None;
                state.playback = None;
                Update::Media { playback: None }
            }
            AppEvent::MediaTimeline {
                track_key,
                timeline,
                seek,
                seek_id,
            } => {
                let Some(snapshot) = state
                    .playback
                    .as_mut()
                    .filter(|item| item.track_key == track_key)
                else {
                    return;
                };
                snapshot.set_timeline(timeline);
                let update = Update::Timeline {
                    session: snapshot.session,
                    position_ms: snapshot.position_ms,
                    duration_ms: snapshot.duration_ms,
                    playing: snapshot.playing,
                    rate: snapshot.rate,
                    seek,
                    seek_id,
                };
                state.timeline = Some(timeline);
                update
            }
            AppEvent::MediaArt { track_key, art } => {
                let Some(snapshot) = state
                    .playback
                    .as_mut()
                    .filter(|item| item.track_key == track_key)
                else {
                    return;
                };
                snapshot.artwork = art.clone();
                Update::Artwork {
                    session: snapshot.session,
                    artwork: art,
                }
            }
        };
        state.revision += 1;
        let _ = self.app.emit_to(
            crate::shell::NOTCH_WINDOW_LABEL,
            "music:playback",
            MediaEvent {
                revision: state.revision,
                update,
            },
        );
    }
}

#[derive(Default)]
pub struct Playback {
    #[cfg(windows)]
    state: Arc<Mutex<Shared>>,
    #[cfg(windows)]
    service: Mutex<Option<platform_win::MediaService>>,
}

#[cfg(windows)]
impl Playback {
    pub fn disable(&self) {
        let mut service = self.service.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(worker) = service.take() {
            worker.stop();
        }
    }

    fn set_enabled(&self, app: AppHandle, enabled: bool) -> Result<(), String> {
        if !enabled {
            self.disable();
            return Ok(());
        }
        let mut service = self.service.lock().unwrap_or_else(|e| e.into_inner());
        if service.is_none() {
            *service = Some(
                platform_win::MediaService::start(EventSink {
                    app,
                    state: self.state.clone(),
                })
                .map_err(|e| e.to_string())?,
            );
        }
        Ok(())
    }
}

fn ensure_notch(window: &WebviewWindow) -> Result<(), String> {
    (window.label() == crate::shell::NOTCH_WINDOW_LABEL)
        .then_some(())
        .ok_or_else(|| "Music controls belong to the notch window".into())
}

#[tauri::command]
pub async fn media_set_enabled(
    window: WebviewWindow,
    app: AppHandle,
    enabled: bool,
) -> Result<(), String> {
    ensure_notch(&window)?;
    #[cfg(windows)]
    {
        use tauri::Manager;
        tauri::async_runtime::spawn_blocking(move || {
            app.state::<Playback>().set_enabled(app.clone(), enabled)
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (app, enabled);
        Ok(())
    }
}

#[tauri::command]
pub fn media_snapshot(
    window: WebviewWindow,
    playback: State<'_, Playback>,
) -> Result<Bootstrap, String> {
    ensure_notch(&window)?;
    #[cfg(windows)]
    {
        let state = playback.state.lock().unwrap_or_else(|e| e.into_inner());
        let mut playback = state.playback.clone();
        if let (Some(item), Some(timeline)) = (&mut playback, state.timeline) {
            item.set_timeline(timeline);
        }
        Ok(Bootstrap {
            revision: state.revision,
            playback,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = playback;
        Ok(Bootstrap {
            revision: 0,
            playback: None,
        })
    }
}

#[tauri::command]
pub async fn media_control(
    window: WebviewWindow,
    playback: State<'_, Playback>,
    session: u64,
    action: Action,
    seek_id: Option<u64>,
) -> Result<bool, String> {
    ensure_notch(&window)?;
    #[cfg(windows)]
    {
        let command = match action {
            Action::Toggle => MediaCmd::PlayPause,
            Action::Next => MediaCmd::Next,
            Action::Previous => MediaCmd::Prev,
            Action::Seek { millis } => MediaCmd::Seek(millis as f64 / 1000.0, seek_id),
            Action::Prepare => MediaCmd::Prepare,
        };
        let response = playback
            .service
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
            .and_then(|worker| worker.send(session, command));
        tauri::async_runtime::spawn_blocking(move || {
            response.is_some_and(|rx| {
                rx.recv_timeout(std::time::Duration::from_secs(8))
                    .unwrap_or(false)
            })
        })
        .await
        .map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    {
        let _ = (playback, session, seek_id);
        if let Action::Seek { millis } = action {
            let _ = millis;
        }
        Ok(false)
    }
}
