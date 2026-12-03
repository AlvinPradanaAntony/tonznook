//! Tonznook windowing & platform shell module.

pub mod catskin;
pub mod catwin;
pub mod display;
pub mod hit_test;
pub mod memory;
pub mod notchblur;
pub mod platform_win;
pub mod tray;

use std::sync::{Arc, Mutex};

use tauri::{App, AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

use display::DisplayState;
use hit_test::HitState;

pub const NOTCH_WINDOW_LABEL: &str = "notch";
const GLOBAL_TOGGLE_SHORTCUT: &str = "Ctrl+Alt+Space";

#[derive(Clone, Default)]
pub struct FocusState {
    previous_hwnd: Arc<Mutex<Option<isize>>>,
}

#[derive(Clone, Default)]
pub struct ArrowsState {
    registered: Arc<Mutex<bool>>,
}

impl FocusState {
    pub fn remember_external_foreground(&self) {
        if let Some(fg) = platform_win::foreground_window()
            && !platform_win::belongs_to_current_process(fg)
            && let Ok(mut guard) = self.previous_hwnd.lock()
        {
            *guard = Some(fg);
        }
    }

    fn set_previous(&self, hwnd: isize) {
        if !platform_win::belongs_to_current_process(hwnd)
            && let Ok(mut guard) = self.previous_hwnd.lock()
        {
            *guard = Some(hwnd);
        }
    }

    fn take_previous(&self) -> Option<isize> {
        self.previous_hwnd.lock().ok().and_then(|mut g| g.take())
    }
}

#[tauri::command]
pub fn keyboard_focus(
    window: tauri::WebviewWindow,
    focus_state: State<'_, FocusState>,
    display: State<'_, DisplayState>,
    focus: bool,
) {
    let Some(own_hwnd) = platform_win::window_hwnd(&window) else {
        return;
    };

    if focus {
        if let Some(prev) = platform_win::save_and_focus_window(own_hwnd) {
            focus_state.set_previous(prev);
        }
    } else {
        if window.label() == NOTCH_WINDOW_LABEL {
            display.on_notch_closed();
        }
        if let Some(prev) = focus_state.take_previous() {
            platform_win::restore_previous_window(own_hwnd, prev);
        }
    }
}

#[tauri::command]
pub async fn notch_arrows(
    app: AppHandle,
    arrows_state: State<'_, ArrowsState>,
    want: bool,
) -> Result<(), String> {
    let Ok(mut guard) = arrows_state.registered.lock() else {
        return Ok(());
    };
    if *guard == want {
        return Ok(());
    }

    let left = Shortcut::new(None, Code::ArrowLeft);
    let right = Shortcut::new(None, Code::ArrowRight);

    if want {
        let _ = app.global_shortcut().unregister(left);
        let _ = app.global_shortcut().unregister(right);

        let left_res = app.global_shortcut().on_shortcut(left, |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = app.emit("notch://arrow", -1_i8);
            }
        });
        let right_res = app.global_shortcut().on_shortcut(right, |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = app.emit("notch://arrow", 1_i8);
            }
        });

        match (left_res, right_res) {
            (Ok(()), Ok(())) => {
                *guard = true;
            }
            (l, r) => {
                if let Err(err) = &l {
                    eprintln!("tonznook: failed to register global ArrowLeft: {err}");
                }
                if let Err(err) = &r {
                    eprintln!("tonznook: failed to register global ArrowRight: {err}");
                }
                let _ = app.global_shortcut().unregister(left);
                let _ = app.global_shortcut().unregister(right);
                *guard = false;
            }
        }
    } else {
        let _ = app.global_shortcut().unregister(left);
        let _ = app.global_shortcut().unregister(right);
        *guard = false;
    }
    Ok(())
}

/// Wakes and opens the existing notch window when a second app instance launches.
pub fn handle_single_instance(app: &AppHandle) {
    if let Some(display) = app.try_state::<DisplayState>() {
        display.set_unhide_while_open(app);
    }
    if let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) {
        let _ = window.show();
        if let Some(hwnd) = platform_win::window_hwnd(&window) {
            platform_win::raise_topmost(hwnd);
        }
    }
    let _ = app.emit("notch://open", ());
}

pub fn init_shell(app: &mut App) -> tauri::Result<()> {
    let display_state = app.state::<DisplayState>().inner().clone();
    let hit_state = app.state::<HitState>().inner().clone();
    let blur_state = app.state::<notchblur::BlurState>().inner().clone();
    let cat_state = app.state::<catwin::CatWinState>().inner().clone();

    if let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) {
        let initial_config = display_state.config();
        display::place_notch_window(&window, &initial_config, &display_state);
        let _ = window.show();
        if let Some(hwnd) = platform_win::window_hwnd(&window) {
            platform_win::set_click_through(hwnd, true);
        }
        let _ = window.set_ignore_cursor_events(true);
    }

    hit_test::spawn_hit_test_thread(app.handle().clone(), hit_state);
    display::spawn_display_watcher(app.handle().clone(), display_state);
    notchblur::spawn_blur_thread(app.handle().clone(), blur_state);
    catwin::spawn_cat_thread(app.handle().clone(), cat_state);

    if let Err(err) = app.global_shortcut().on_shortcut(
        GLOBAL_TOGGLE_SHORTCUT,
        |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                if let Some(display) = app.try_state::<DisplayState>() {
                    display.set_unhide_while_open(app);
                }
                let _ = app.emit("notch://shortcut", ());
            }
        },
    ) {
        eprintln!("tonznook: failed to register global shortcut {GLOBAL_TOGGLE_SHORTCUT}: {err}");
    }

    let tray_state = tray::build_tray(app)?;
    app.manage(tray_state);

    Ok(())
}
