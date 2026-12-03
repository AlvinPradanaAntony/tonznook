//! WebView2 memory target control for idle notch state.

use tauri::{AppHandle, Manager};

use super::{platform_win, NOTCH_WINDOW_LABEL};

#[tauri::command]
pub fn memory_low(app: AppHandle, low: bool) {
    if let Some(window) = app.get_webview_window(NOTCH_WINDOW_LABEL) {
        platform_win::set_webview_memory_low(&window, low);
    }
}
