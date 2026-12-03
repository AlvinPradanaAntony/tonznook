//! Background cursor-polling hit-test and click-through engine.
//!
//! Runs on a dedicated thread so main-thread UI/OLE drags cannot wedge
//! click-through state.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use super::notchblur::{BlurState, FrostRect};
use super::{FocusState, NOTCH_WINDOW_LABEL, platform_win};

/// Margin (CSS px) added around `HitRect` when an external drag enters the notch area.
pub const DROP_MARGIN_PX: f64 = 24.0;

const POLL_ACTIVE_MS: u64 = 16;
const POLL_IDLE_MS: u64 = 50;
const NEAR_DISTANCE_PX: f64 = 80.0;
const FACE_SAMPLE_INTERVAL: Duration = Duration::from_millis(33);

#[derive(Clone, Copy, Serialize)]
struct FaceCursor {
    session: u64,
    x: i32,
    y: i32,
    scale: f64,
    pressed: bool,
    screen: (i32, i32),
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuddyHit {
    pub rect: HitRect,
    #[serde(default)]
    pub keeps_hover: bool,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockHit {
    rect: HitRect,
    active_top: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HitRegions {
    rect: HitRect,
    buddy: Option<BuddyHit>,
    dock: Option<DockHit>,
    #[serde(default)]
    activity_rects: Vec<HitRect>,
    hover_rect: Option<HitRect>,
    revision: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum DockZone {
    Below,
    Body,
    Outside,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum HoverZone {
    Notch,
    Activity,
    Outside,
}

impl DockHit {
    fn interactive_rect(self) -> Option<HitRect> {
        self.active_top.map(|y| HitRect {
            y,
            h: self.rect.y + self.rect.h - y,
            ..self.rect
        })
    }

    fn zone_at(self, main: HitRect, x: f64, y: f64) -> DockZone {
        if self.rect.contains(x, y) {
            DockZone::Below
        } else if main.contains(x, y) {
            DockZone::Body
        } else {
            DockZone::Outside
        }
    }
}

impl HitRect {
    pub fn is_empty(&self) -> bool {
        self.w <= 0.0 || self.h <= 0.0
    }

    pub fn contains(&self, px: f64, py: f64) -> bool {
        if self.is_empty() {
            return false;
        }
        px >= self.x && px <= self.x + self.w && py >= self.y && py <= self.y + self.h
    }

    /// Euclidean distance from `(px, py)` to the rectangle (`0.0` when inside).
    pub fn distance(&self, px: f64, py: f64) -> f64 {
        if self.is_empty() {
            return f64::INFINITY;
        }
        let dx = if px < self.x {
            self.x - px
        } else if px > self.x + self.w {
            px - (self.x + self.w)
        } else {
            0.0
        };
        let dy = if py < self.y {
            self.y - py
        } else if py > self.y + self.h {
            py - (self.y + self.h)
        } else {
            0.0
        };
        (dx * dx + dy * dy).sqrt()
    }

    /// Returns a copy expanded symmetrically by `margin` on all sides.
    pub fn grown(&self, margin: f64) -> Self {
        if self.is_empty() {
            return *self;
        }
        Self {
            x: self.x - margin,
            y: self.y - margin,
            w: (self.w + 2.0 * margin).max(0.0),
            h: (self.h + 2.0 * margin).max(0.0),
        }
    }
}

#[derive(Clone, Default)]
struct HitInner {
    rect: HitRect,
    buddy: Option<BuddyHit>,
    pinned: bool,
    dock: Option<DockHit>,
    activity_rects: Arc<[HitRect]>,
    hover_rect: Option<HitRect>,
    revision: Option<u64>,
}

impl HitInner {
    fn activity_at(&self, x: f64, y: f64) -> bool {
        self.activity_rects.iter().any(|rect| rect.contains(x, y))
    }

    fn evaluate(&self, x: f64, y: f64, external_drag: bool) -> (bool, HoverZone) {
        let main = if external_drag {
            self.rect.grown(DROP_MARGIN_PX)
        } else {
            self.rect
        };
        let inside_main = main.contains(x, y);
        let inside_buddy = self.buddy.filter(|buddy| buddy.rect.contains(x, y));
        let inside_dock = !external_drag
            && self
                .dock
                .and_then(DockHit::interactive_rect)
                .is_some_and(|rect| rect.contains(x, y));
        let inside_activity = !external_drag && self.activity_at(x, y);
        let hover = if inside_activity {
            HoverZone::Activity
        } else if inside_main
            || inside_dock
            || inside_buddy.is_some_and(|buddy| buddy.keeps_hover)
            || (!external_drag && self.hover_rect.is_some_and(|rect| rect.contains(x, y)))
        {
            HoverZone::Notch
        } else {
            HoverZone::Outside
        };
        (
            inside_main || inside_buddy.is_some() || inside_dock || inside_activity,
            hover,
        )
    }

    fn distance(&self, x: f64, y: f64) -> f64 {
        let main_and_buddy = self.rect.distance(x, y).min(
            self.buddy
                .map_or(f64::INFINITY, |buddy| buddy.rect.distance(x, y)),
        );
        self.activity_rects
            .iter()
            .fold(main_and_buddy, |distance, rect| {
                distance.min(rect.distance(x, y))
            })
    }
}

#[derive(Clone, Default)]
pub struct HitState {
    inner: Arc<Mutex<HitInner>>,
    refresh_requested: Arc<AtomicBool>,
    face_revision: Arc<AtomicU64>,
}

impl HitState {
    fn update_face_revision(&self, revision: u64) {
        self.face_revision.fetch_max(revision, Ordering::AcqRel);
    }

    pub fn face_session(&self) -> Option<u64> {
        let revision = self.face_revision.load(Ordering::Acquire);
        (revision > 0 && revision.is_multiple_of(2)).then_some(revision)
    }

    fn set_regions(&self, regions: HitRegions) -> bool {
        let Ok(mut guard) = self.inner.lock() else {
            return false;
        };
        // A delayed animation or frost update must not restore removed regions.
        if guard.revision.is_some() && regions.revision <= guard.revision {
            return false;
        }
        guard.revision = regions.revision;
        guard.rect = regions.rect;
        guard.buddy = regions.buddy.filter(|buddy| !buddy.rect.is_empty());
        guard.dock = regions.dock;
        guard.activity_rects = regions.activity_rects.into();
        guard.hover_rect = regions.hover_rect;
        true
    }

    pub fn set_pinned(&self, pinned: bool) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.pinned = pinned;
        }
    }

    fn snapshot(&self) -> HitInner {
        self.inner.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn refresh(&self, window: &WebviewWindow) {
        self.refresh_requested.store(true, Ordering::Release);
        if let Some(hwnd) = platform_win::window_hwnd(window) {
            if let Some((dx, dy, _)) = platform_win::cursor_relative_to_window(hwnd) {
                let (inside, _) = self.snapshot().evaluate(dx, dy, false);
                apply_click_through(window, hwnd, !inside);
            } else {
                apply_click_through(window, hwnd, true);
            }
        }
    }
}

fn apply_click_through(window: &WebviewWindow, hwnd: isize, ignore: bool) {
    platform_win::set_click_through(hwnd, ignore);
    let _ = window.set_ignore_cursor_events(ignore);
}

#[tauri::command]
pub fn set_hit_rect(
    app: AppHandle,
    state: State<'_, HitState>,
    blur: State<'_, BlurState>,
    regions: HitRegions,
    frost: Option<FrostRect>,
    page_w: Option<f64>,
) {
    if !state.set_regions(regions) {
        return;
    }
    let notch_hwnd = app
        .get_webview_window(NOTCH_WINDOW_LABEL)
        .and_then(|win| platform_win::window_hwnd(&win))
        .unwrap_or(0);
    blur.update(notch_hwnd, frost, page_w);
}

#[tauri::command]
pub fn set_pinned(state: State<'_, HitState>, pinned: bool) {
    state.set_pinned(pinned);
}

#[tauri::command]
pub fn set_face_sampling(state: State<'_, HitState>, window: WebviewWindow, revision: u64) {
    if window.label() == NOTCH_WINDOW_LABEL {
        state.update_face_revision(revision);
    }
}

pub fn spawn_hit_test_thread(app: AppHandle, state: HitState) {
    std::thread::Builder::new()
        .name("tonznook-hit-test".into())
        .spawn(move || {
            let mut was_inside_window = false;
            let mut last_hover = HoverZone::Outside;
            let mut prev_btn_down = false;
            let mut external_drag = false;
            let mut last_cursor = None;
            let mut last_dock_zone = None;
            let mut last_face_sample = None;
            let mut last_face_emit: Option<Instant> = None;

            loop {
                let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) else {
                    break;
                };
                let Some(hwnd) = platform_win::window_hwnd(&window) else {
                    std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                    continue;
                };
                if !platform_win::is_window_valid(hwnd) {
                    break;
                }

                if !platform_win::is_window_visible(hwnd) {
                    if was_inside_window {
                        was_inside_window = false;
                        apply_click_through(&window, hwnd, true);
                    }
                    if last_hover != HoverZone::Outside {
                        last_hover = HoverZone::Outside;
                        let _ = app.emit("notch://hover", last_hover);
                    }
                    prev_btn_down = false;
                    external_drag = false;
                    last_cursor = None;
                    last_dock_zone = None;
                    last_face_sample = None;
                    std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                    continue;
                }

                let btn_down = platform_win::is_primary_button_down();
                let face_session = state.face_session();
                let Some(sample) = platform_win::cursor_sample(hwnd, face_session.is_some()) else {
                    std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                    continue;
                };
                let (dx, dy, cursor) = (sample.x, sample.y, sample.screen);
                if let Some((session, (x, y, scale))) = face_session.zip(sample.client) {
                    let value = (session, x, y, scale);
                    if last_face_sample != Some(value)
                        && last_face_emit.is_none_or(|at| at.elapsed() >= FACE_SAMPLE_INTERVAL)
                        && state.face_session() == Some(session)
                    {
                        last_face_sample = Some(value);
                        last_face_emit = Some(Instant::now());
                        let _ = app.emit_to(
                            NOTCH_WINDOW_LABEL,
                            "notch://face-cursor",
                            FaceCursor {
                                session,
                                x,
                                y,
                                scale,
                                pressed: btn_down,
                                screen: cursor,
                            },
                        );
                    }
                } else {
                    last_face_sample = None;
                }

                let hit = state.snapshot();
                if btn_down && !prev_btn_down && !was_inside_window {
                    external_drag = !hit.activity_at(dx, dy);
                } else if !btn_down {
                    external_drag = false;
                }
                prev_btn_down = btn_down;

                let moved = last_cursor
                    .replace(cursor)
                    .is_some_and(|previous| previous != cursor);
                if let Some(dock) = hit.dock {
                    if moved && !btn_down {
                        let zone = dock.zone_at(hit.rect, dx, dy);
                        if last_dock_zone != Some(zone) {
                            last_dock_zone = Some(zone);
                            let _ = app.emit("notch://dock-motion", zone);
                        }
                    }
                } else {
                    last_dock_zone = None;
                }
                let (inside_window, hover) = hit.evaluate(dx, dy, external_drag);
                let forced_refresh = state.refresh_requested.swap(false, Ordering::AcqRel);

                if inside_window != was_inside_window || forced_refresh {
                    if inside_window {
                        if let Some(focus_state) = app.try_state::<FocusState>() {
                            focus_state.remember_external_foreground();
                        }
                        if let Some(under) = platform_win::window_under_pointer()
                            && under != hwnd
                        {
                            platform_win::post_mouse_leave(under);
                        }
                        apply_click_through(&window, hwnd, false);
                    } else {
                        apply_click_through(&window, hwnd, true);
                    }
                    was_inside_window = inside_window;
                }

                if hover != last_hover {
                    last_hover = hover;
                    let _ = app.emit("notch://hover", hover);
                }

                let dist = hit.distance(dx, dy);
                let delay =
                    if inside_window || hit.pinned || external_drag || dist < NEAR_DISTANCE_PX {
                        POLL_ACTIVE_MS
                    } else {
                        POLL_IDLE_MS
                    };
                std::thread::sleep(Duration::from_millis(delay));
            }
        })
        .expect("failed to spawn hit-test thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn face_sampling_ignores_stale_enable_and_disable() {
        let state = HitState::default();
        assert_eq!(state.face_session(), None);
        state.update_face_revision(3);
        state.update_face_revision(2);
        assert_eq!(state.face_session(), None);
        state.update_face_revision(4);
        state.update_face_revision(3);
        assert_eq!(state.face_session(), Some(4));
        state.update_face_revision(5);
        assert_eq!(state.face_session(), None);
    }

    #[test]
    fn contains_handles_bounds_and_empty() {
        let rect = HitRect {
            x: 100.0,
            y: 0.0,
            w: 188.0,
            h: 30.0,
        };
        assert!(rect.contains(100.0, 0.0));
        assert!(rect.contains(288.0, 30.0));
        assert!(rect.contains(190.0, 15.0));
        assert!(!rect.contains(99.9, 15.0));
        assert!(!rect.contains(288.1, 15.0));
        assert!(!rect.contains(190.0, 30.1));

        let empty = HitRect::default();
        assert!(!empty.contains(0.0, 0.0));
    }

    #[test]
    fn distance_is_zero_inside_and_euclidean_outside() {
        let rect = HitRect {
            x: 10.0,
            y: 20.0,
            w: 40.0,
            h: 20.0,
        };
        assert_eq!(rect.distance(25.0, 30.0), 0.0);
        assert_eq!(rect.distance(10.0, 20.0), 0.0);
        assert!((rect.distance(7.0, 16.0) - 5.0).abs() < 1e-9);
        assert!((rect.distance(55.0, 30.0) - 5.0).abs() < 1e-9);
        assert!(HitRect::default().distance(0.0, 0.0).is_infinite());
    }

    #[test]
    fn grown_expands_non_empty_and_preserves_empty() {
        let rect = HitRect {
            x: 100.0,
            y: 0.0,
            w: 200.0,
            h: 30.0,
        };
        let expanded = rect.grown(24.0);
        assert_eq!(
            expanded,
            HitRect {
                x: 76.0,
                y: -24.0,
                w: 248.0,
                h: 78.0,
            }
        );
        assert_eq!(HitRect::default().grown(24.0), HitRect::default());
    }

    #[test]
    fn evaluate_hit_handles_compact_and_open_buddy() {
        let main = HitRect {
            x: 280.0,
            y: 0.0,
            w: 200.0,
            h: 32.0,
        };
        let buddy = HitRect {
            x: 392.0,
            y: 16.0,
            w: 76.0,
            h: 76.0,
        };

        let mut hit = HitInner {
            rect: main,
            buddy: Some(BuddyHit {
                rect: buddy,
                keeps_hover: false,
            }),
            ..HitInner::default()
        };
        assert_eq!(hit.evaluate(430.0, 60.0, false), (true, HoverZone::Outside));
        assert_eq!(hit.evaluate(320.0, 16.0, false), (true, HoverZone::Notch));
        assert_eq!(
            hit.evaluate(100.0, 60.0, false),
            (false, HoverZone::Outside)
        );

        hit.buddy.as_mut().unwrap().keeps_hover = true;
        assert_eq!(hit.evaluate(430.0, 60.0, false), (true, HoverZone::Notch));
    }

    #[test]
    fn activity_buttons_capture_clicks_and_hover_without_joining_the_drop_rect() {
        let hit = HitInner {
            rect: HitRect {
                x: 280.0,
                y: 0.0,
                w: 200.0,
                h: 32.0,
            },
            activity_rects: Arc::from([
                HitRect {
                    x: 500.0,
                    y: 2.0,
                    w: 28.0,
                    h: 28.0,
                },
                HitRect {
                    x: 532.0,
                    y: 2.0,
                    w: 28.0,
                    h: 28.0,
                },
            ]),
            ..HitInner::default()
        };
        assert_eq!(
            hit.evaluate(514.0, 16.0, false),
            (true, HoverZone::Activity)
        );
        assert_eq!(
            hit.evaluate(548.0, 16.0, false),
            (true, HoverZone::Activity)
        );
        assert_eq!(
            hit.evaluate(490.0, 16.0, false),
            (false, HoverZone::Outside)
        );
        assert_eq!(
            hit.evaluate(530.0, 16.0, false),
            (false, HoverZone::Outside)
        );
        assert_eq!(
            hit.evaluate(514.0, 31.0, false),
            (false, HoverZone::Outside)
        );
        assert_eq!(hit.evaluate(514.0, 16.0, true), (false, HoverZone::Outside));
        assert_eq!(hit.evaluate(490.0, 16.0, true), (true, HoverZone::Notch));
        assert_eq!(hit.distance(548.0, 16.0), 0.0);
    }

    #[test]
    fn activity_snapshot_removal_rejects_older_updates() {
        let state = HitState::default();
        let regions = |revision, activity_rects| HitRegions {
            rect: HitRect::default(),
            buddy: None,
            dock: None,
            activity_rects,
            hover_rect: None,
            revision: Some(revision),
        };
        let button = HitRect {
            x: 10.0,
            y: 10.0,
            w: 28.0,
            h: 28.0,
        };
        assert!(state.set_regions(regions(1, vec![button])));
        assert!(state.snapshot().activity_at(20.0, 20.0));
        assert!(state.set_regions(regions(3, vec![])));
        assert!(!state.set_regions(regions(2, vec![button])));
        assert!(!state.snapshot().activity_at(20.0, 20.0));

        let legacy: HitRegions =
            serde_json::from_str(r#"{"rect":{"x":0,"y":0,"w":20,"h":20}}"#).unwrap();
        assert!(legacy.activity_rects.is_empty());
        assert!(HitState::default().set_regions(legacy));
    }

    #[test]
    fn dock_can_detect_motion_without_capturing_and_keep_its_previous_top() {
        let body = HitRect {
            x: 80.0,
            y: 0.0,
            w: 680.0,
            h: 268.0,
        };
        let mut dock = DockHit {
            rect: HitRect {
                x: 0.0,
                y: 268.0,
                w: 840.0,
                h: 72.0,
            },
            active_top: None,
        };
        assert_eq!(dock.zone_at(body, 20.0, 340.0), DockZone::Below);
        assert_eq!(dock.zone_at(body, 20.0, 341.0), DockZone::Outside);
        assert_eq!(dock.zone_at(body, 850.0, 330.0), DockZone::Outside);
        assert!(dock.interactive_rect().is_none());

        dock.active_top = Some(196.0);
        let active = dock.interactive_rect().unwrap();
        assert!(active.contains(420.0, 220.0));
        assert!(active.contains(20.0, 340.0));
        assert!(!active.contains(20.0, 341.0));
        assert!(!active.contains(20.0, 180.0));
        assert_eq!(dock.zone_at(body, 420.0, 220.0), DockZone::Body);
    }

    #[test]
    fn transition_hover_keeps_peek_without_capturing_clicks_or_drops() {
        let hit = HitInner {
            hover_rect: Some(HitRect {
                x: 40.0,
                y: 0.0,
                w: 140.0,
                h: 36.0,
            }),
            ..HitInner::default()
        };
        assert_eq!(hit.evaluate(65.0, 20.0, false), (false, HoverZone::Notch));
        assert_eq!(hit.evaluate(65.0, 20.0, true), (false, HoverZone::Outside));
        assert_eq!(
            hit.evaluate(190.0, 20.0, false),
            (false, HoverZone::Outside)
        );
    }
}
