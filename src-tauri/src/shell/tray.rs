//! System tray integration with Windows dark-mode context menu.

use tauri::image::Image;
use tauri::menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Emitter, Manager};

use super::display::DisplayState;
use super::{platform_win, NOTCH_WINDOW_LABEL};

const MENU_OPEN_ID: &str = "open";
const MENU_HIDE_FULLSCREEN_ID: &str = "hide_fullscreen";
const MENU_HIDE_MAXIMIZED_ID: &str = "hide_maximized";
const MENU_QUIT_ID: &str = "quit";

pub struct TrayState {
    _tray: TrayIcon,
    hide_fs_item: CheckMenuItem<tauri::Wry>,
    hide_max_item: CheckMenuItem<tauri::Wry>,
}

pub fn sync_menu_checks(app: &AppHandle, hide_fullscreen: bool, hide_maximized: bool) {
    if let Some(tray_state) = app.try_state::<TrayState>() {
        let _ = tray_state.hide_fs_item.set_checked(hide_fullscreen);
        let _ = tray_state.hide_max_item.set_checked(hide_maximized);
    }
}

fn open_notch_from_tray(app: &AppHandle) {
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

pub fn build_tray(app: &App) -> tauri::Result<TrayState> {
    platform_win::force_dark_tray_menus();

    let cfg = app
        .try_state::<DisplayState>()
        .map(|d| d.config())
        .unwrap_or_default();

    let open_item = MenuItemBuilder::with_id(MENU_OPEN_ID, "Open Tonznook").build(app)?;
    let hide_fs_item =
        CheckMenuItemBuilder::with_id(MENU_HIDE_FULLSCREEN_ID, "Hide in Fullscreen")
            .checked(cfg.hide_fullscreen)
            .build(app)?;
    let hide_max_item =
        CheckMenuItemBuilder::with_id(MENU_HIDE_MAXIMIZED_ID, "Hide when Maximized")
            .checked(cfg.hide_maximized)
            .build(app)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItemBuilder::with_id(MENU_QUIT_ID, "Quit Tonznook").build(app)?;

    let menu = MenuBuilder::new(app)
        .items(&[
            &open_item,
            &hide_fs_item,
            &hide_max_item,
            &separator,
            &quit_item,
        ])
        .build()?;

    let mut builder = TrayIconBuilder::new()
        .tooltip("Tonznook")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            MENU_OPEN_ID => open_notch_from_tray(app),
            MENU_HIDE_FULLSCREEN_ID => {
                if let Some(display) = app.try_state::<DisplayState>() {
                    let cur = display.config();
                    display.set_hide_rules(app, !cur.hide_fullscreen, cur.hide_maximized);
                }
            }
            MENU_HIDE_MAXIMIZED_ID => {
                if let Some(display) = app.try_state::<DisplayState>() {
                    let cur = display.config();
                    display.set_hide_rules(app, cur.hide_fullscreen, !cur.hide_maximized);
                }
            }
            MENU_QUIT_ID => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_notch_from_tray(tray.app_handle());
            }
        });

    let tray_icon = Image::from_bytes(include_bytes!("../../icons/64x64.png"))
        .ok()
        .or_else(|| app.default_window_icon().cloned());
    if let Some(icon) = tray_icon {
        builder = builder.icon(icon);
    }

    let tray = builder.build(app)?;
    Ok(TrayState {
        _tray: tray,
        hide_fs_item,
        hide_max_item,
    })
}
