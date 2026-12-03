//! Floating "Free" 3D-Buddy desktop overlay window (`"cat"`).
//!
//! Creates the second transparent click-through Tauri window lazily when
//! `catSide === "free"`, manages smooth Win32 cursor dragging clamped inside
//! active monitor work areas, and relays chat/state events with `"notch"`.

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use super::hit_test::HitRect;
use super::{platform_win, NOTCH_WINDOW_LABEL};

pub const CAT_WINDOW_LABEL: &str = "cat";
pub const CAT_WIN_W: f64 = 460.0;
pub const CAT_WIN_H: f64 = 340.0;
const CAT_WIN_MARGIN: f64 = 24.0;
const SCREEN_PAD: f64 = 8.0;
const POS_FILE_NAME: &str = "cat-pos.json";
const POLL_ACTIVE_MS: u64 = 16;
const POLL_IDLE_MS: u64 = 150;
#[cfg(windows)]
const NOTCH_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,Translate,msEdgeTranslate,SpareRendererForSitePerProcess,OptimizationHints,MediaRouter,AutofillServerCommunication --disable-background-networking --disable-component-update --disable-sync --no-pings --renderer-process-limit=1";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkArea {
    pub left: f64,
    pub top: f64,
    pub w: f64,
    pub h: f64,
}

impl Default for WorkArea {
    fn default() -> Self {
        Self {
            left: 0.0,
            top: 0.0,
            w: 1920.0,
            h: 1080.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatPlacePayload {
    /// Buddy top-left X inside `"cat"` window coordinates.
    pub x: f64,
    /// Buddy top-left Y inside `"cat"` window coordinates.
    pub y: f64,
    /// `"cat"` window top-left X in logical desktop coordinates.
    pub win_x: f64,
    /// `"cat"` window top-left Y in logical desktop coordinates.
    pub win_y: f64,
    /// `"left"` when buddy sits on the left half (bubble opens right), `"right"` otherwise.
    pub side: String,
    /// `true` when buddy sits in the lower portion of the screen (bubble grows upward).
    pub up: bool,
    /// Active monitor work area transformed into `"cat"` window coordinates.
    pub area: WorkArea,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CatRelayEvent {
    kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    payload: Option<Value>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
struct SavedCatPos {
    x: f64,
    y: f64,
}

#[derive(Debug, Clone, Copy)]
struct DragAnchor {
    offset_x: f64,
    offset_y: f64,
}

#[derive(Default)]
struct CatWinInner {
    want_active: bool,
    hide_when_open: bool,
    notch_open: bool,
    fullscreen_hidden: bool,
    buddy_size: f64,
    screen_pos: Option<(f64, f64)>,
    last_place: Option<CatPlacePayload>,
    hit_rect: Option<HitRect>,
    visible_hit: bool,
    dragging: Option<DragAnchor>,
    last_click_through: Option<bool>,
    window_shown: bool,
}

#[derive(Clone, Default)]
pub struct CatWinState {
    inner: Arc<Mutex<CatWinInner>>,
    op_lock: Arc<tauri::async_runtime::Mutex<()>>,
}

/// Computes OS-agnostic buddy & overlay window placement clamped inside `work`.
pub fn compute_free_placement(
    raw_screen_x: f64,
    raw_screen_y: f64,
    size: f64,
    work: WorkArea,
) -> CatPlacePayload {
    let clamped_size = size.clamp(40.0, 140.0);
    let min_x = work.left + SCREEN_PAD;
    let max_x = (work.left + work.w - clamped_size - SCREEN_PAD).max(min_x);
    let min_y = work.top + SCREEN_PAD;
    let max_y = (work.top + work.h - clamped_size - SCREEN_PAD).max(min_y);

    let sx = raw_screen_x.clamp(min_x, max_x);
    let sy = raw_screen_y.clamp(min_y, max_y);

    let center_x = sx + clamped_size * 0.5;
    let side = if center_x > work.left + work.w * 0.5 {
        "right"
    } else {
        "left"
    };
    let up = sy > work.top + work.h * 0.58;

    let local_x = if side == "right" {
        CAT_WIN_W - CAT_WIN_MARGIN - clamped_size
    } else {
        CAT_WIN_MARGIN
    };
    let local_y = if up {
        CAT_WIN_H - CAT_WIN_MARGIN - clamped_size
    } else {
        CAT_WIN_MARGIN
    };

    let win_x = (sx - local_x).round();
    let win_y = (sy - local_y).round();

    CatPlacePayload {
        x: (sx - win_x).round(),
        y: (sy - win_y).round(),
        win_x,
        win_y,
        side: side.to_string(),
        up,
        area: WorkArea {
            left: work.left - win_x,
            top: work.top - win_y,
            w: work.w,
            h: work.h,
        },
    }
}

fn pos_file_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|d| d.join(POS_FILE_NAME))
}

fn load_saved_pos(app: &AppHandle) -> Option<(f64, f64)> {
    let path = pos_file_path(app)?;
    let raw = fs::read_to_string(path).ok()?;
    let pos = serde_json::from_str::<SavedCatPos>(&raw).ok()?;
    if pos.x.is_finite() && pos.y.is_finite() {
        Some((pos.x, pos.y))
    } else {
        None
    }
}

fn save_pos(app: &AppHandle, x: f64, y: f64) {
    let Some(path) = pos_file_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&SavedCatPos { x, y }) {
        let _ = fs::write(path, json);
    }
}

fn work_area_for_notch(app: &AppHandle) -> WorkArea {
    if let Some(notch) = app.get_webview_window(NOTCH_WINDOW_LABEL)
        && let Some(hwnd) = platform_win::window_hwnd(&notch)
        && let Some((left, top, w, h, _)) = platform_win::monitor_work_area_for_window(hwnd)
    {
        return WorkArea { left, top, w, h };
    }
    if let Some((px, py)) = platform_win::cursor_screen_pos()
        && let Some((left, top, w, h, _)) = platform_win::monitor_work_area_at(px, py)
    {
        return WorkArea { left, top, w, h };
    }
    WorkArea::default()
}

fn work_area_near_point(app: &AppHandle, lx: f64, ly: f64) -> WorkArea {
    if let Some(cat_win) = app.get_webview_window(CAT_WINDOW_LABEL)
        && let Some(hwnd) = platform_win::window_hwnd(&cat_win)
        && let Some((_, _, _, _, scale)) = platform_win::monitor_work_area_for_window(hwnd)
        && let Some((left, top, w, h, _)) =
            platform_win::monitor_work_area_at((lx * scale) as i32, (ly * scale) as i32)
    {
        return WorkArea { left, top, w, h };
    }
    work_area_for_notch(app)
}

fn default_screen_pos(work: WorkArea, size: f64) -> (f64, f64) {
    let sx = (work.left + work.w * 0.5 + 210.0)
        .min(work.left + work.w - size - SCREEN_PAD * 2.0)
        .max(work.left + SCREEN_PAD);
    let sy = work.top + 74.0;
    (sx, sy)
}

fn ensure_cat_window(app: &AppHandle, place: &CatPlacePayload) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window(CAT_WINDOW_LABEL) {
        return Ok(win);
    }

    let mut builder = WebviewWindowBuilder::new(
        app,
        CAT_WINDOW_LABEL,
        WebviewUrl::App("index.html?window=cat".into()),
    )
    .title("Tonznook Buddy")
    .position(place.win_x, place.win_y)
    .inner_size(CAT_WIN_W, CAT_WIN_H)
    .transparent(true)
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .visible(false)
    .disable_drag_drop_handler();

    #[cfg(windows)]
    {
        // All WebView2 windows sharing the default user data dir must match browser args.
        builder = builder.additional_browser_args(NOTCH_BROWSER_ARGS);
    }

    let win = builder.build().map_err(|err| {
        let msg = format!("failed creating free buddy window: {err}");
        eprintln!("tonznook: {msg}");
        msg
    })?;

    Ok(win)
}

fn apply_click_through(win: &WebviewWindow, inner: &mut CatWinInner, ignore: bool) {
    if inner.last_click_through == Some(ignore) {
        return;
    }
    inner.last_click_through = Some(ignore);
    if let Some(hwnd) = platform_win::window_hwnd(win) {
        platform_win::set_click_through(hwnd, ignore);
    }
    let _ = win.set_ignore_cursor_events(ignore);
}

fn apply_visibility_and_placement(app: &AppHandle, state: &CatWinState) -> Result<(), String> {
    let (should_show, size, current_pos) = {
        let Ok(mut inner) = state.inner.lock() else {
            return Ok(());
        };
        if inner.buddy_size <= 0.0 {
            inner.buddy_size = 76.0;
        }
        if inner.screen_pos.is_none() {
            inner.screen_pos = load_saved_pos(app);
        }
        let show = inner.want_active
            && !inner.fullscreen_hidden
            && !(inner.hide_when_open && inner.notch_open);
        (show, inner.buddy_size, inner.screen_pos)
    };

    if !should_show {
        if let Some(win) = app.get_webview_window(CAT_WINDOW_LABEL) {
            let _ = win.hide();
            if let Ok(mut inner) = state.inner.lock() {
                inner.window_shown = false;
                inner.dragging = None;
                apply_click_through(&win, &mut inner, true);
            }
        }
        return Ok(());
    }

    let work = match current_pos {
        Some((sx, sy)) => work_area_near_point(app, sx, sy),
        None => work_area_for_notch(app),
    };
    let (raw_x, raw_y) = current_pos.unwrap_or_else(|| default_screen_pos(work, size));
    let place = compute_free_placement(raw_x, raw_y, size, work);

    if let Ok(mut inner) = state.inner.lock() {
        inner.screen_pos = Some((place.win_x + place.x, place.win_y + place.y));
        inner.last_place = Some(place.clone());
    }

    let win = ensure_cat_window(app, &place)?;

    let _ = win.set_size(LogicalSize::new(CAT_WIN_W, CAT_WIN_H));
    let _ = win.set_position(LogicalPosition::new(place.win_x, place.win_y));

    let needs_show = state
        .inner
        .lock()
        .map(|g| !g.window_shown)
        .unwrap_or(true);
    if needs_show {
        let _ = win.show();
        if let Some(hwnd) = platform_win::window_hwnd(&win) {
            platform_win::raise_topmost(hwnd);
        }
        if let Ok(mut inner) = state.inner.lock() {
            // Apply WS_EX_LAYERED | WS_EX_TRANSPARENT after show() so DWM commits composition first.
            let ignore = !inner.visible_hit;
            apply_click_through(&win, &mut inner, ignore);
            inner.window_shown = true;
        }
    }

    let _ = app.emit_to(CAT_WINDOW_LABEL, "cat://place", &place);
    Ok(())
}

/// Keeps the free buddy hidden while a fullscreen application covers the screen.
pub fn sync_fullscreen_hidden(app: &AppHandle, hidden: bool) {
    let Some(state) = app.try_state::<CatWinState>() else {
        return;
    };
    let changed = {
        let Ok(mut inner) = state.inner.lock() else {
            return;
        };
        if inner.fullscreen_hidden == hidden {
            false
        } else {
            inner.fullscreen_hidden = hidden;
            true
        }
    };
    if changed {
        let _ = apply_visibility_and_placement(app, state.inner());
    }
}

#[tauri::command]
pub async fn cat_free(
    app: AppHandle,
    state: State<'_, CatWinState>,
    action: String,
    payload: Option<Value>,
) -> Result<Option<Value>, String> {
    match action.as_str() {
        "sync" => {
            let _op_guard = state.op_lock.lock().await;
            if let Some(obj) = payload.as_ref().and_then(|v| v.as_object()) {
                let enabled = obj.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
                let free = obj.get("free").and_then(|v| v.as_bool()).unwrap_or(false);
                let size = obj.get("size").and_then(|v| v.as_f64()).unwrap_or(76.0);
                let hide_when_open = obj
                    .get("hideWhenOpen")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let open = obj.get("open").and_then(|v| v.as_bool()).unwrap_or(false);

                if let Ok(mut inner) = state.inner.lock() {
                    inner.want_active = enabled && free;
                    inner.buddy_size = size;
                    inner.hide_when_open = hide_when_open;
                    inner.notch_open = open;
                }
            }
            apply_visibility_and_placement(&app, state.inner())?;
        }
        "hit" => {
            let rect = payload
                .as_ref()
                .and_then(|v| v.get("hit"))
                .and_then(|v| serde_json::from_value::<HitRect>(v.clone()).ok())
                .filter(|r| !r.is_empty());
            let vis = payload
                .as_ref()
                .and_then(|v| v.get("vis"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);

            if let Ok(mut inner) = state.inner.lock() {
                inner.hit_rect = rect;
                inner.visible_hit = vis;
                if let Some(win) = app.get_webview_window(CAT_WINDOW_LABEL)
                    && inner.dragging.is_none()
                    && !vis
                {
                    apply_click_through(&win, &mut inner, true);
                }
            }
        }
        "drag" => {
            let drag_action = payload
                .as_ref()
                .and_then(|v| v.get("action"))
                .and_then(|v| v.as_str())
                .unwrap_or("end");

            if drag_action == "start" {
                let cat_win = app.get_webview_window(CAT_WINDOW_LABEL);
                let cursor = platform_win::cursor_screen_pos();
                let mut began = false;
                if let (Some(win), Some((px, py))) = (cat_win.as_ref(), cursor)
                    && let Ok(mut inner) = state.inner.lock()
                    && let Some((sx, sy)) = inner.screen_pos
                {
                    let scale = platform_win::window_hwnd(win)
                        .map(platform_win::window_dpi_scale)
                        .unwrap_or(1.0);
                    let lx = (px as f64) / scale;
                    let ly = (py as f64) / scale;
                    inner.dragging = Some(DragAnchor {
                        offset_x: lx - sx,
                        offset_y: ly - sy,
                    });
                    apply_click_through(win, &mut inner, false);
                    began = true;
                }
                if !began && let Ok(mut inner) = state.inner.lock() {
                    inner.dragging = None;
                }
            } else {
                let to_save = if let Ok(mut inner) = state.inner.lock() {
                    inner.dragging = None;
                    inner.screen_pos
                } else {
                    None
                };
                if let Some((sx, sy)) = to_save {
                    save_pos(&app, sx, sy);
                }
            }
        }
        "ready" => {
            let _op_guard = state.op_lock.lock().await;
            let place = {
                let mut existing = state
                    .inner
                    .lock()
                    .ok()
                    .and_then(|g| g.last_place.clone());
                if existing.is_none() {
                    let size = state
                        .inner
                        .lock()
                        .ok()
                        .map(|g| if g.buddy_size > 0.0 { g.buddy_size } else { 76.0 })
                        .unwrap_or(76.0);
                    let work = work_area_for_notch(&app);
                    let pos = load_saved_pos(&app).unwrap_or_else(|| default_screen_pos(work, size));
                    let computed = compute_free_placement(pos.0, pos.1, size, work);
                    if let Ok(mut inner) = state.inner.lock() {
                        inner.screen_pos = Some((computed.win_x + computed.x, computed.win_y + computed.y));
                        inner.last_place = Some(computed.clone());
                    }
                    existing = Some(computed);
                }
                existing
            };
            if let Some(p) = &place {
                let _ = app.emit_to(CAT_WINDOW_LABEL, "cat://place", p);
            }
            let _ = app.emit_to(NOTCH_WINDOW_LABEL, "cat://need-sync", ());
            return Ok(place.and_then(|p| serde_json::to_value(serde_json::json!({ "place": p })).ok()));
        }
        "poni" | "chat" => {
            if let Some(p) = payload {
                let _ = app.emit_to(CAT_WINDOW_LABEL, "cat://poni", p);
            }
        }
        "send" | "open" | "undo" | "confirm" => {
            let _ = app.emit_to(
                NOTCH_WINDOW_LABEL,
                "cat://relay",
                CatRelayEvent {
                    kind: action,
                    payload,
                },
            );
        }
        _ => {}
    }
    Ok(None)
}

pub fn spawn_cat_thread(app: AppHandle, state: CatWinState) {
    std::thread::Builder::new()
        .name("tonznook-cat-window".into())
        .spawn(move || loop {
            let (shown, dragging, hit_rect, visible_hit, size) = {
                let Ok(inner) = state.inner.lock() else {
                    std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                    continue;
                };
                (
                    inner.window_shown,
                    inner.dragging,
                    inner.hit_rect,
                    inner.visible_hit,
                    if inner.buddy_size > 0.0 {
                        inner.buddy_size
                    } else {
                        76.0
                    },
                )
            };

            if !shown {
                std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                continue;
            }

            let Some(win) = app.get_webview_window(CAT_WINDOW_LABEL) else {
                std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                continue;
            };
            let Some(hwnd) = platform_win::window_hwnd(&win) else {
                std::thread::sleep(Duration::from_millis(POLL_IDLE_MS));
                continue;
            };

            if let Some(anchor) = dragging {
                if !platform_win::is_primary_button_down() {
                    let pos_to_save = if let Ok(mut inner) = state.inner.lock() {
                        inner.dragging = None;
                        inner.screen_pos
                    } else {
                        None
                    };
                    if let Some((sx, sy)) = pos_to_save {
                        save_pos(&app, sx, sy);
                    }
                    let _ = app.emit_to(CAT_WINDOW_LABEL, "cat://drag-end", ());
                } else if let Some((px, py)) = platform_win::cursor_screen_pos() {
                    let scale = platform_win::window_dpi_scale(hwnd);
                    let work = platform_win::monitor_work_area_at(px, py)
                        .map(|(left, top, w, h, m_scale)| {
                            let lx = (px as f64) / m_scale;
                            let ly = (py as f64) / m_scale;
                            (
                                WorkArea { left, top, w, h },
                                lx - anchor.offset_x,
                                ly - anchor.offset_y,
                            )
                        })
                        .unwrap_or_else(|| {
                            let lx = (px as f64) / scale;
                            let ly = (py as f64) / scale;
                            (
                                WorkArea::default(),
                                lx - anchor.offset_x,
                                ly - anchor.offset_y,
                            )
                        });

                    let place = compute_free_placement(work.1, work.2, size, work.0);
                    let changed = {
                        let Ok(mut inner) = state.inner.lock() else {
                            continue;
                        };
                        let sx = place.win_x + place.x;
                        let sy = place.win_y + place.y;
                        let moved = inner
                            .screen_pos
                            .map(|(ox, oy)| (ox - sx).abs() >= 0.5 || (oy - sy).abs() >= 0.5)
                            .unwrap_or(true);
                        if moved {
                            inner.screen_pos = Some((sx, sy));
                            inner.last_place = Some(place.clone());
                        }
                        moved
                    };
                    if changed {
                        let _ = win.set_position(LogicalPosition::new(place.win_x, place.win_y));
                        let _ = app.emit_to(CAT_WINDOW_LABEL, "cat://place", &place);
                    }
                }
                std::thread::sleep(Duration::from_millis(POLL_ACTIVE_MS));
                continue;
            }

            let ignore = if !visible_hit {
                true
            } else if let (Some(rect), Some((dx, dy, _))) =
                (hit_rect, platform_win::cursor_relative_to_window(hwnd))
            {
                !rect.contains(dx, dy)
            } else {
                true
            };

            if let Ok(mut inner) = state.inner.lock() {
                apply_click_through(&win, &mut inner, ignore);
            }

            std::thread::sleep(Duration::from_millis(POLL_ACTIVE_MS));
        })
        .expect("failed to spawn free buddy thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn placement_clamps_to_work_area_and_flips_bubble_side_and_up() {
        let work = WorkArea {
            left: 0.0,
            top: 40.0,
            w: 1920.0,
            h: 1000.0,
        };

        // Near top-left corner: bubble opens right & down
        let tl = compute_free_placement(-50.0, 10.0, 80.0, work);
        assert_eq!(tl.side, "left");
        assert!(!tl.up);
        assert_eq!(tl.win_x + tl.x, 8.0);
        assert_eq!(tl.win_y + tl.y, 48.0);
        assert_eq!(tl.x, CAT_WIN_MARGIN);
        assert_eq!(tl.y, CAT_WIN_MARGIN);

        // Near bottom-right corner: bubble opens left & up
        let br = compute_free_placement(3000.0, 2000.0, 80.0, work);
        assert_eq!(br.side, "right");
        assert!(br.up);
        assert_eq!(br.win_x + br.x, 1920.0 - 80.0 - 8.0);
        assert_eq!(br.win_y + br.y, 1040.0 - 80.0 - 8.0);
        assert_eq!(br.x, CAT_WIN_W - CAT_WIN_MARGIN - 80.0);
        assert_eq!(br.y, CAT_WIN_H - CAT_WIN_MARGIN - 80.0);
        // Screen area left matches 0 - win_x in window coordinates
        assert_eq!(br.area.left, -br.win_x);
    }
}
