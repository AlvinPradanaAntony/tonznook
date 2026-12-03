//! Display selection, DPI-safe top-edge placement, and fullscreen/z-order watcher.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Monitor, PhysicalPosition, State, WebviewWindow};

use super::hit_test::HitState;
use super::notchblur::BlurState;
use super::platform_win::WindowCoverage;
use super::{platform_win, tray, NOTCH_WINDOW_LABEL};

pub const NOTCH_LOGICAL_WIDTH: f64 = 840.0;
pub const NOTCH_LOGICAL_HEIGHT: f64 = 560.0;

const FULLSCREEN_POLL_MS: u64 = 400;

#[derive(Debug, Clone, Serialize)]
pub struct MonitorInfo {
    pub name: String,
    pub primary: bool,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayConfig {
    pub monitor: Option<String>,
    #[serde(default)]
    pub offset: f64,
    #[serde(default = "default_hide_fullscreen")]
    pub hide_fullscreen: bool,
    #[serde(default)]
    pub hide_maximized: bool,
}

fn default_hide_fullscreen() -> bool {
    true
}

impl Default for DisplayConfig {
    fn default() -> Self {
        Self {
            monitor: None,
            offset: 0.0,
            hide_fullscreen: true,
            hide_maximized: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct MonitorRect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum FaceCoverage {
    Desktop,
    Maximized,
    Fullscreen,
}

impl From<WindowCoverage> for FaceCoverage {
    fn from(value: WindowCoverage) -> Self {
        match value {
            WindowCoverage::None => Self::Desktop,
            WindowCoverage::Maximized => Self::Maximized,
            WindowCoverage::Fullscreen => Self::Fullscreen,
        }
    }
}

#[derive(Clone, Copy, Serialize)]
struct FaceCoverageEvent {
    session: u64,
    coverage: FaceCoverage,
}

#[derive(Default)]
struct DisplayRuntime {
    config: DisplayConfig,
    hidden_for_coverage: bool,
    unhide_while_open: bool,
    last_foreground: Option<isize>,
    target_monitor: Option<MonitorRect>,
}

#[derive(Clone, Default)]
pub struct DisplayState {
    inner: Arc<Mutex<DisplayRuntime>>,
}

impl DisplayState {
    pub fn config(&self) -> DisplayConfig {
        self.inner
            .lock()
            .map(|g| g.config.clone())
            .unwrap_or_default()
    }

    pub fn set_unhide_while_open(&self, app: &AppHandle) {
        let should_show = if let Ok(mut guard) = self.inner.lock() {
            guard.unhide_while_open = true;
            let was_hidden = guard.hidden_for_coverage;
            guard.hidden_for_coverage = false;
            was_hidden
        } else {
            false
        };

        if let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) {
            if should_show {
                let _ = window.show();
                let _ = app.emit("notch://visibility", true);
                if let Some(hit_state) = app.try_state::<HitState>() {
                    hit_state.refresh(&window);
                }
            }
            if let Some(hwnd) = platform_win::window_hwnd(&window) {
                platform_win::raise_topmost(hwnd);
                if let Some(blur_state) = app.try_state::<BlurState>() {
                    blur_state.sync_zorder(hwnd);
                }
            }
        }
    }

    pub fn on_notch_closed(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.unhide_while_open = false;
        }
    }

    pub fn set_hide_rules(&self, app: &AppHandle, hide_fullscreen: bool, hide_maximized: bool) {
        let updated = if let Ok(mut guard) = self.inner.lock() {
            guard.config.hide_fullscreen = hide_fullscreen;
            guard.config.hide_maximized = hide_maximized;
            guard.config.clone()
        } else {
            return;
        };

        tray::sync_menu_checks(app, updated.hide_fullscreen, updated.hide_maximized);
        let _ = app.emit("notch://display-config", &updated);
        self.evaluate_visibility_now(app);
    }

    pub fn evaluate_visibility_now(&self, app: &AppHandle) {
        let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) else {
            return;
        };
        let Some(hwnd) = platform_win::window_hwnd(&window) else {
            return;
        };
        let (config, unhide_while_open, prev_hidden, mon_rect) = {
            let Ok(guard) = self.inner.lock() else {
                return;
            };
            (
                guard.config.clone(),
                guard.unhide_while_open,
                guard.hidden_for_coverage,
                guard.target_monitor,
            )
        };
        let Some(mon) = mon_rect else {
            return;
        };
        let (coverage, _) =
            platform_win::foreground_coverage_on_monitor(hwnd, mon.x, mon.y, mon.w, mon.h);
        let should_hide = should_hide_for_coverage(&config, coverage, unhide_while_open);
        if should_hide != prev_hidden {
            if let Ok(mut guard) = self.inner.lock() {
                guard.hidden_for_coverage = should_hide;
            }
            apply_window_visibility(app, &window, hwnd, should_hide);
        }
    }
}

pub fn should_hide_for_coverage(
    config: &DisplayConfig,
    coverage: WindowCoverage,
    unhide_while_open: bool,
) -> bool {
    if unhide_while_open {
        return false;
    }
    match coverage {
        WindowCoverage::Fullscreen => config.hide_fullscreen,
        WindowCoverage::Maximized => config.hide_maximized,
        WindowCoverage::None => false,
    }
}

fn apply_window_visibility(app: &AppHandle, window: &WebviewWindow, hwnd: isize, hide: bool) {
    if hide {
        if let Some(blur_state) = app.try_state::<BlurState>() {
            blur_state.hide();
        }
        let _ = window.hide();
    } else {
        let _ = window.show();
        platform_win::raise_topmost(hwnd);
        if let Some(blur_state) = app.try_state::<BlurState>() {
            blur_state.sync_zorder(hwnd);
        }
        if let Some(hit_state) = app.try_state::<HitState>() {
            hit_state.refresh(window);
        }
    }
    super::catwin::sync_fullscreen_hidden(app, hide);
    let _ = app.emit("notch://visibility", !hide);
}

/// Computes `(x, y)` in physical pixels for top-edge centered placement, clamped to the monitor bounds.
pub fn compute_top_position(
    monitor_pos: (i32, i32),
    monitor_size: (u32, u32),
    window_size: (u32, u32),
    offset_px: i32,
    top_inset_px: i32,
) -> (i32, i32) {
    let mon_w = monitor_size.0 as i32;
    let mon_h = monitor_size.1 as i32;
    let win_w = window_size.0 as i32;

    let min_x = monitor_pos.0;
    let max_x = monitor_pos.0 + (mon_w - win_w).max(0);
    let centered_x = monitor_pos.0 + ((mon_w - win_w) / 2) + offset_px;
    let x = centered_x.clamp(min_x, max_x);

    let max_y = monitor_pos.1 + (mon_h - 40).max(0);
    let y = (monitor_pos.1 + top_inset_px.max(0)).min(max_y);
    (x, y)
}

/// Assigns deterministic unique labels when multiple monitors share the same OS name.
pub fn unique_monitor_names<I>(raw_names: I) -> Vec<String>
where
    I: IntoIterator<Item = Option<String>>,
{
    let cleaned: Vec<String> = raw_names
        .into_iter()
        .enumerate()
        .map(|(idx, name)| match name {
            Some(n) if !n.trim().is_empty() => n.trim().to_string(),
            _ => format!("Display {}", idx + 1),
        })
        .collect();

    let mut totals: HashMap<String, usize> = HashMap::new();
    for name in &cleaned {
        *totals.entry(name.clone()).or_insert(0) += 1;
    }

    let mut seen: HashMap<String, usize> = HashMap::new();
    cleaned
        .into_iter()
        .map(|name| {
            let count = totals.get(&name).copied().unwrap_or(1);
            let occurrence = seen.entry(name.clone()).or_insert(0);
            *occurrence += 1;
            if count > 1 && *occurrence > 1 {
                format!("{name} ({occurrence})")
            } else {
                name
            }
        })
        .collect()
}

fn collect_monitors(window: &WebviewWindow) -> Vec<(String, bool, Monitor)> {
    let Ok(monitors) = window.available_monitors() else {
        return Vec::new();
    };
    let primary = window.primary_monitor().ok().flatten();
    let names = unique_monitor_names(monitors.iter().map(|m| m.name().cloned()));

    monitors
        .into_iter()
        .zip(names)
        .map(|(mon, unique_name)| {
            let is_primary = primary
                .as_ref()
                .is_some_and(|p| p.position() == mon.position() && p.size() == mon.size());
            (unique_name, is_primary, mon)
        })
        .collect()
}

fn select_target_monitor(
    monitors: &[(String, bool, Monitor)],
    preferred_name: Option<&str>,
) -> Option<Monitor> {
    if let Some(target) = preferred_name
        && let Some((_, _, mon)) = monitors.iter().find(|(name, _, _)| name == target)
    {
        return Some(mon.clone());
    }
    monitors
        .iter()
        .find(|(_, is_primary, _)| *is_primary)
        .or_else(|| monitors.first())
        .map(|(_, _, mon)| mon.clone())
}

/// Places the notch window at the top center of the target monitor using a 2-pass DPI loop.
pub fn place_notch_window(window: &WebviewWindow, config: &DisplayConfig, state: &DisplayState) {
    let monitors = collect_monitors(window);
    let Some(monitor) = select_target_monitor(&monitors, config.monitor.as_deref()) else {
        return;
    };

    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let scale = monitor.scale_factor().max(1.0);
    let top_inset = platform_win::top_taskbar_inset(
        mon_pos.x,
        mon_pos.y,
        mon_size.width as i32,
        mon_size.height as i32,
    );
    let offset_px = (config.offset * scale).round() as i32;

    let expected_phys_w = (NOTCH_LOGICAL_WIDTH * scale).round() as u32;
    let expected_phys_h = (NOTCH_LOGICAL_HEIGHT * scale).round() as u32;

    // Pass 1: Move to target monitor so Windows settles into the target monitor's DPI context.
    let (x1, y1) = compute_top_position(
        (mon_pos.x, mon_pos.y),
        (mon_size.width, mon_size.height),
        (expected_phys_w, expected_phys_h),
        offset_px,
        top_inset,
    );
    let _ = window.set_position(PhysicalPosition::new(x1, y1));
    let _ = window.set_size(LogicalSize::new(NOTCH_LOGICAL_WIDTH, NOTCH_LOGICAL_HEIGHT));

    // Pass 2: Re-read outer size after any cross-DPI resize and re-align cleanly.
    let actual_size = window
        .outer_size()
        .map(|s| (s.width, s.height))
        .unwrap_or((expected_phys_w, expected_phys_h));
    let (x2, y2) = compute_top_position(
        (mon_pos.x, mon_pos.y),
        (mon_size.width, mon_size.height),
        actual_size,
        offset_px,
        top_inset,
    );
    let _ = window.set_position(PhysicalPosition::new(x2, y2));

    if let Some(hwnd) = platform_win::window_hwnd(window) {
        platform_win::raise_topmost(hwnd);
    }

    if let Ok(mut guard) = state.inner.lock() {
        guard.target_monitor = Some(MonitorRect {
            x: mon_pos.x,
            y: mon_pos.y,
            w: mon_size.width as i32,
            h: mon_size.height as i32,
        });
    }
}

#[tauri::command]
pub fn display_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) else {
        return Vec::new();
    };
    collect_monitors(&window)
        .into_iter()
        .map(|(name, primary, mon)| {
            let size = mon.size();
            MonitorInfo {
                name,
                primary,
                width: size.width,
                height: size.height,
            }
        })
        .collect()
}

#[tauri::command]
pub fn display_apply(app: AppHandle, state: State<'_, DisplayState>, config: DisplayConfig) {
    let needs_place = if let Ok(mut guard) = state.inner.lock() {
        let moved = guard.config.monitor != config.monitor
            || (guard.config.offset - config.offset).abs() > f64::EPSILON;
        guard.config = config.clone();
        moved
    } else {
        true
    };

    if needs_place && let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) {
        place_notch_window(&window, &config, &state);
        if let Some(hit_state) = app.try_state::<HitState>() {
            hit_state.refresh(&window);
        }
    }

    tray::sync_menu_checks(&app, config.hide_fullscreen, config.hide_maximized);
    state.evaluate_visibility_now(&app);
}

pub fn spawn_display_watcher(app: AppHandle, display: DisplayState) {
    std::thread::Builder::new()
        .name("tonznook-display-watcher".into())
        .spawn(move || {
            let mut last_face_coverage = None;
            let mut last_fullscreen = false;
            loop {
                std::thread::sleep(Duration::from_millis(FULLSCREEN_POLL_MS));

                let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) else {
                    break;
                };
                let Some(hwnd) = platform_win::window_hwnd(&window) else {
                    continue;
                };
                if !platform_win::is_window_valid(hwnd) {
                    break;
                }

                let mon_rect = {
                    let Ok(guard) = display.inner.lock() else {
                        continue;
                    };
                    guard.target_monitor
                };

                let Some(mon) = mon_rect else {
                    continue;
                };

                let (coverage, fg) =
                    platform_win::foreground_coverage_on_monitor(hwnd, mon.x, mon.y, mon.w, mon.h);
                let (should_hide, visibility_changed, raise) = {
                    let Ok(mut guard) = display.inner.lock() else {
                        continue;
                    };
                    if guard.target_monitor != Some(mon) {
                        continue;
                    }
                    let should_hide =
                        should_hide_for_coverage(&guard.config, coverage, guard.unhide_while_open);
                    let changed = guard.hidden_for_coverage != should_hide;
                    guard.hidden_for_coverage = should_hide;
                    let raise = !should_hide && fg.is_some() && fg != guard.last_foreground;
                    if raise {
                        guard.last_foreground = fg;
                    }
                    (should_hide, changed, raise)
                };
                if visibility_changed {
                    apply_window_visibility(&app, &window, hwnd, should_hide);
                }
                let fullscreen = coverage == WindowCoverage::Fullscreen;
                if fullscreen != last_fullscreen {
                    last_fullscreen = fullscreen;
                    let _ = app.emit("notch://fullscreen", fullscreen);
                }

                if raise {
                    platform_win::raise_topmost(hwnd);
                }
                let session = app.state::<HitState>().face_session();
                if let Some(session) = session.filter(|_| !should_hide) {
                    let value = (session, coverage, mon);
                    if last_face_coverage != Some(value) {
                        last_face_coverage = Some(value);
                        let _ = app.emit_to(
                            NOTCH_WINDOW_LABEL,
                            "notch://face-coverage",
                            FaceCoverageEvent {
                                session,
                                coverage: coverage.into(),
                            },
                        );
                    }
                } else {
                    last_face_coverage = None;
                }
            }
        })
        .expect("failed to spawn display watcher thread");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_top_position_centers_and_clamps() {
        // 1920x1080 primary monitor, 760x560 window, 0 offset, 0 inset
        assert_eq!(
            compute_top_position((0, 0), (1920, 1080), (760, 560), 0, 0),
            (580, 0)
        );
        // Offset shifts right, top taskbar pushes y down
        assert_eq!(
            compute_top_position((1920, 0), (2560, 1440), (760, 560), 40, 48),
            (2860, 48)
        );
        // Clamped within monitor horizontal bounds
        assert_eq!(
            compute_top_position((0, 0), (1920, 1080), (760, 560), -5000, 0),
            (0, 0)
        );
        assert_eq!(
            compute_top_position((0, 0), (1920, 1080), (760, 560), 5000, 0),
            (1160, 0)
        );
    }

    #[test]
    fn unique_monitor_names_disambiguates_duplicates() {
        let names = unique_monitor_names([
            Some("DELL U2720Q".to_string()),
            Some("DELL U2720Q".to_string()),
            Some("LG UltraFine".to_string()),
            None,
        ]);
        assert_eq!(
            names,
            vec![
                "DELL U2720Q".to_string(),
                "DELL U2720Q (2)".to_string(),
                "LG UltraFine".to_string(),
                "Display 4".to_string(),
            ]
        );
    }

    #[test]
    fn coverage_hiding_respects_fullscreen_maximized_and_unhide() {
        let cfg = DisplayConfig::default();
        assert!(should_hide_for_coverage(&cfg, WindowCoverage::Fullscreen, false));
        assert!(!should_hide_for_coverage(&cfg, WindowCoverage::Maximized, false));
        assert!(!should_hide_for_coverage(&cfg, WindowCoverage::Fullscreen, true));

        let max_cfg = DisplayConfig {
            hide_maximized: true,
            ..cfg
        };
        assert!(should_hide_for_coverage(&max_cfg, WindowCoverage::Maximized, false));
    }
}
