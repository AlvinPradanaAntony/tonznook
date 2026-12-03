//! Isolated Win32 and WebView2 platform adapter for the Tonznook shell.
//!
//! All raw OS handles stay behind `isize` opaque identifiers so the rest of
//! `shell/` remains platform-agnostic and unit-testable.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WindowCoverage {
    None,
    Maximized,
    Fullscreen,
}

pub(super) struct CursorSample {
    pub x: f64,
    pub y: f64,
    pub screen: (i32, i32),
    pub client: Option<(i32, i32, f64)>,
}

/// Classifies a foreground window's screen coverage.
///
/// A frameless window covering the monitor (`covers_monitor && !has_caption`) is
/// treated as fullscreen even if `is_zoomed` is true (e.g., Chrome/Edge/VS Code
/// entering F11 from a maximized state).
pub fn classify_window_coverage(
    exclusive: bool,
    covers_monitor: bool,
    has_caption: bool,
    is_zoomed: bool,
) -> WindowCoverage {
    if exclusive || (covers_monitor && (!has_caption || !is_zoomed)) {
        WindowCoverage::Fullscreen
    } else if is_zoomed {
        WindowCoverage::Maximized
    } else {
        WindowCoverage::None
    }
}

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use tauri::WebviewWindow;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::{w, Interface, PCSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, ScreenToClient, HMONITOR, MONITORINFO,
        MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress, LoadLibraryW};
    use windows::Win32::System::Threading::{
        AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, GetDpiForWindow, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
    };
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetAncestor, GetClassNameW, GetCursorPos, GetDesktopWindow,
        GetForegroundWindow, GetShellWindow, GetSystemMetrics, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, IsZoomed, PostMessageW,
        SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, WindowFromPoint, GA_ROOT,
        GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST, SM_SWAPBUTTON, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, WS_CAPTION, WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };

    use super::{classify_window_coverage, CursorSample, WindowCoverage};

    const WM_MOUSELEAVE: u32 = 0x02A3;
    const COVER_TOLERANCE_PX: i32 = 2;

    #[inline]
    fn to_hwnd(raw: isize) -> HWND {
        HWND(raw as *mut c_void)
    }

    pub fn window_hwnd(window: &WebviewWindow) -> Option<isize> {
        window.hwnd().ok().map(|h| h.0 as isize)
    }

    pub fn is_window_valid(hwnd: isize) -> bool {
        if hwnd == 0 {
            return false;
        }
        unsafe { IsWindow(Some(to_hwnd(hwnd))).as_bool() }
    }

    pub fn is_window_visible(hwnd: isize) -> bool {
        if hwnd == 0 {
            return false;
        }
        unsafe { IsWindowVisible(to_hwnd(hwnd)).as_bool() }
    }

    /// Returns the window-relative CSS coordinates and physical screen position.
    pub fn cursor_relative_to_window(hwnd: isize) -> Option<(f64, f64, (i32, i32))> {
        cursor_sample(hwnd, false).map(|sample| (sample.x, sample.y, sample.screen))
    }

    pub(in crate::shell) fn cursor_sample(
        hwnd: isize,
        include_client: bool,
    ) -> Option<CursorSample> {
        if hwnd == 0 {
            return None;
        }
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return None;
            }
            let mut rect = RECT::default();
            if GetWindowRect(to_hwnd(hwnd), &mut rect).is_err() {
                return None;
            }
            let dpi = GetDpiForWindow(to_hwnd(hwnd));
            let scale = if dpi == 0 { 1.0 } else { (dpi as f64) / 96.0 };
            let dx = (pt.x - rect.left) as f64 / scale;
            let dy = (pt.y - rect.top) as f64 / scale;
            let screen = (pt.x, pt.y);
            let client = (include_client && ScreenToClient(to_hwnd(hwnd), &mut pt).as_bool())
                .then_some((pt.x, pt.y, scale));
            Some(CursorSample {
                x: dx,
                y: dy,
                screen,
                client,
            })
        }
    }

    /// Toggles `WS_EX_TRANSPARENT` directly on the Win32 window so main-thread drags cannot wedge click-through.
    pub fn set_click_through(hwnd: isize, ignore: bool) {
        if hwnd == 0 {
            return;
        }
        unsafe {
            let h = to_hwnd(hwnd);
            let style = GetWindowLongPtrW(h, GWL_EXSTYLE);
            let transparent_bit = WS_EX_TRANSPARENT.0 as isize;
            let layered_bit = WS_EX_LAYERED.0 as isize;
            let desired = if ignore {
                style | transparent_bit | layered_bit
            } else {
                style & !transparent_bit
            };
            if desired != style {
                SetWindowLongPtrW(h, GWL_EXSTYLE, desired);
            }
        }
    }

    pub fn is_primary_button_down() -> bool {
        unsafe {
            let swapped = GetSystemMetrics(SM_SWAPBUTTON) != 0;
            let vk = if swapped { VK_RBUTTON } else { VK_LBUTTON };
            (GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000) != 0
        }
    }

    pub fn any_mouse_button_down() -> bool {
        unsafe {
            [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON]
                .iter()
                .any(|vk| (GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000) != 0)
        }
    }

    /// Returns the root top-level window currently under the pointer, if any.
    pub fn window_under_pointer() -> Option<isize> {
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return None;
            }
            let child = WindowFromPoint(pt);
            if child.0.is_null() {
                return None;
            }
            let root = GetAncestor(child, GA_ROOT);
            let target = if root.0.is_null() { child } else { root };
            Some(target.0 as isize)
        }
    }

    pub fn belongs_to_current_process(hwnd: isize) -> bool {
        if hwnd == 0 {
            return false;
        }
        unsafe {
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(to_hwnd(hwnd), Some(&mut pid));
            pid != 0 && pid == GetCurrentProcessId()
        }
    }

    /// Posts `WM_MOUSELEAVE` to clear sticky hover highlights on underlying windows.
    pub fn post_mouse_leave(hwnd: isize) {
        if hwnd == 0 || belongs_to_current_process(hwnd) || any_mouse_button_down() {
            return;
        }
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_ok() {
                let child = WindowFromPoint(pt);
                if !child.0.is_null() && !belongs_to_current_process(child.0 as isize) {
                    let _ = PostMessageW(Some(child), WM_MOUSELEAVE, WPARAM(0), LPARAM(0));
                }
            }
            let _ = PostMessageW(Some(to_hwnd(hwnd)), WM_MOUSELEAVE, WPARAM(0), LPARAM(0));
        }
    }

    pub fn raise_topmost(hwnd: isize) {
        if hwnd == 0 {
            return;
        }
        unsafe {
            let _ = SetWindowPos(
                to_hwnd(hwnd),
                Some(HWND_TOPMOST),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    }

    /// Returns the height in physical pixels of a Windows taskbar docked at the top edge of `monitor_rect`.
    pub fn top_taskbar_inset(mon_x: i32, mon_y: i32, mon_w: i32, mon_h: i32) -> i32 {
        let mut inset = 0;
        unsafe {
            if let Ok(primary) = FindWindowW(w!("Shell_TrayWnd"), None) {
                inset = inset.max(check_top_bar(primary, mon_x, mon_y, mon_w, mon_h));
            }
            let mut after = HWND::default();
            loop {
                match FindWindowExW(
                    None,
                    if after.0.is_null() { None } else { Some(after) },
                    w!("Shell_SecondaryTrayWnd"),
                    None,
                ) {
                    Ok(secondary) if !secondary.0.is_null() => {
                        inset = inset.max(check_top_bar(secondary, mon_x, mon_y, mon_w, mon_h));
                        after = secondary;
                    }
                    _ => break,
                }
            }
        }
        inset
    }

    fn check_top_bar(hwnd: HWND, mon_x: i32, mon_y: i32, mon_w: i32, mon_h: i32) -> i32 {
        unsafe {
            if !IsWindowVisible(hwnd).as_bool() {
                return 0;
            }
            let mut rect = RECT::default();
            if GetWindowRect(hwnd, &mut rect).is_err() {
                return 0;
            }
            let bar_w = rect.right - rect.left;
            let bar_h = rect.bottom - rect.top;
            let overlaps_x = rect.right > mon_x && rect.left < mon_x + mon_w;
            let horizontal_bar = bar_w >= bar_h && bar_h > 0 && bar_h < mon_h / 2;
            let docked_top = rect.top <= mon_y + 4 && rect.bottom > mon_y;
            if overlaps_x && horizontal_bar && docked_top {
                (rect.bottom - mon_y).max(0)
            } else {
                0
            }
        }
    }

    fn window_class_name(hwnd: HWND) -> String {
        let mut buf = [0u16; 128];
        let len = unsafe { GetClassNameW(hwnd, &mut buf) };
        if len <= 0 {
            String::new()
        } else {
            String::from_utf16_lossy(&buf[..len as usize])
        }
    }

    fn is_ignored_shell_window(hwnd: HWND) -> bool {
        unsafe {
            if hwnd == GetDesktopWindow() || hwnd == GetShellWindow() {
                return true;
            }
        }
        matches!(
            window_class_name(hwnd).as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        )
    }

    fn window_rect_matches_monitor(
        hwnd: HWND,
        mon_x: i32,
        mon_y: i32,
        mon_w: i32,
        mon_h: i32,
    ) -> bool {
        let hmon = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !unsafe { GetMonitorInfoW(hmon, &mut mi).as_bool() } {
            return false;
        }
        let mr = mi.rcMonitor;
        mr.left == mon_x
            && mr.top == mon_y
            && (mr.right - mr.left) == mon_w
            && (mr.bottom - mr.top) == mon_h
    }

    /// Classifies whether the foreground window is fullscreen or maximized on the target monitor.
    /// Also returns the current foreground HWND so callers can detect foreground changes.
    pub fn foreground_coverage_on_monitor(
        own_hwnd: isize,
        mon_x: i32,
        mon_y: i32,
        mon_w: i32,
        mon_h: i32,
    ) -> (WindowCoverage, Option<isize>) {
        unsafe {
            let fg = GetForegroundWindow();
            let fg_raw = if fg.0.is_null() {
                None
            } else {
                Some(fg.0 as isize)
            };

            if let Ok(quns) = SHQueryUserNotificationState()
                && (quns == QUNS_RUNNING_D3D_FULL_SCREEN || quns == QUNS_PRESENTATION_MODE)
            {
                let on_this_mon =
                    fg.0.is_null() || window_rect_matches_monitor(fg, mon_x, mon_y, mon_w, mon_h);
                if on_this_mon {
                    return (WindowCoverage::Fullscreen, fg_raw);
                }
            }

            let Some(raw) = fg_raw else {
                return (WindowCoverage::None, None);
            };
            if raw == own_hwnd
                || belongs_to_current_process(raw)
                || !IsWindowVisible(fg).as_bool()
                || IsIconic(fg).as_bool()
                || is_ignored_shell_window(fg)
            {
                return (WindowCoverage::None, fg_raw);
            }

            let mut cloaked: u32 = 0;
            let cloaked_ok = DwmGetWindowAttribute(
                fg,
                DWMWA_CLOAKED,
                (&mut cloaked as *mut u32).cast::<c_void>(),
                std::mem::size_of::<u32>() as u32,
            )
            .is_ok();
            if cloaked_ok && cloaked != 0 {
                return (WindowCoverage::None, fg_raw);
            }

            if !window_rect_matches_monitor(fg, mon_x, mon_y, mon_w, mon_h) {
                return (WindowCoverage::None, fg_raw);
            }

            let mut rect = RECT::default();
            let dwm_ok = DwmGetWindowAttribute(
                fg,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                (&mut rect as *mut RECT).cast::<c_void>(),
                std::mem::size_of::<RECT>() as u32,
            )
            .is_ok();
            if !dwm_ok && GetWindowRect(fg, &mut rect).is_err() {
                return (WindowCoverage::None, fg_raw);
            }

            let covers_monitor = rect.left <= mon_x + COVER_TOLERANCE_PX
                && rect.top <= mon_y + COVER_TOLERANCE_PX
                && rect.right >= mon_x + mon_w - COVER_TOLERANCE_PX
                && rect.bottom >= mon_y + mon_h - COVER_TOLERANCE_PX;
            let is_zoomed = IsZoomed(fg).as_bool();
            let has_caption = (GetWindowLongPtrW(fg, GWL_STYLE) as u32 & WS_CAPTION.0) != 0;

            (
                classify_window_coverage(false, covers_monitor, has_caption, is_zoomed),
                fg_raw,
            )
        }
    }

    pub fn foreground_window() -> Option<isize> {
        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                None
            } else {
                Some(fg.0 as isize)
            }
        }
    }

    /// Saves the external foreground HWND (if any) and focuses `own_hwnd`.
    pub fn save_and_focus_window(own_hwnd: isize) -> Option<isize> {
        if own_hwnd == 0 {
            return None;
        }
        unsafe {
            let fg = GetForegroundWindow();
            let prev = if !fg.0.is_null() && (fg.0 as isize) != own_hwnd {
                Some(fg.0 as isize)
            } else {
                None
            };

            let target = to_hwnd(own_hwnd);
            if SetForegroundWindow(target).as_bool() {
                return prev;
            }

            if !fg.0.is_null() {
                let fg_thread = GetWindowThreadProcessId(fg, None);
                let cur_thread = GetCurrentThreadId();
                if fg_thread != 0 && fg_thread != cur_thread {
                    let attached = AttachThreadInput(cur_thread, fg_thread, true).as_bool();
                    let _ = SetForegroundWindow(target);
                    if attached {
                        let _ = AttachThreadInput(cur_thread, fg_thread, false);
                    }
                }
            }
            prev
        }
    }

    /// Restores focus to `prev_hwnd` only if `own_hwnd` still owns foreground focus.
    pub fn restore_previous_window(own_hwnd: isize, prev_hwnd: isize) {
        if own_hwnd == 0 || prev_hwnd == 0 || own_hwnd == prev_hwnd {
            return;
        }
        unsafe {
            let fg = GetForegroundWindow();
            if (fg.0 as isize) != own_hwnd {
                return;
            }
            let prev = to_hwnd(prev_hwnd);
            if IsWindow(Some(prev)).as_bool() && IsWindowVisible(prev).as_bool() {
                let _ = SetForegroundWindow(prev);
            }
        }
    }

    /// Enables dark mode context menus via undocumented `uxtheme.dll` ordinals 135 & 136.
    pub fn force_dark_tray_menus() {
        unsafe {
            let module =
                GetModuleHandleW(w!("uxtheme.dll")).or_else(|_| LoadLibraryW(w!("uxtheme.dll")));
            let Ok(hmod) = module else {
                return;
            };
            if let Some(proc_135) = GetProcAddress(hmod, PCSTR(135usize as *const u8)) {
                let set_preferred_app_mode: unsafe extern "system" fn(i32) -> i32 =
                    std::mem::transmute(proc_135);
                // 2 = ForceDark so tray context menu matches Tonznook's dark shell
                set_preferred_app_mode(2);
            }
            if let Some(proc_136) = GetProcAddress(hmod, PCSTR(136usize as *const u8)) {
                let flush_menu_themes: unsafe extern "system" fn() = std::mem::transmute(proc_136);
                flush_menu_themes();
            }
        }
    }

    /// Returns the cursor position in physical screen pixels.
    pub fn cursor_screen_pos() -> Option<(i32, i32)> {
        unsafe {
            let mut pt = POINT::default();
            GetCursorPos(&mut pt).ok()?;
            Some((pt.x, pt.y))
        }
    }

    fn monitor_work_area_and_scale(hmon: HMONITOR) -> Option<(f64, f64, f64, f64, f64)> {
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !unsafe { GetMonitorInfoW(hmon, &mut mi).as_bool() } {
            return None;
        }
        let mut dpi_x: u32 = 96;
        let mut dpi_y: u32 = 96;
        let _ = unsafe { GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y) };
        let scale = if dpi_x == 0 { 1.0 } else { (dpi_x as f64) / 96.0 };
        let wr = mi.rcWork;
        Some((
            wr.left as f64 / scale,
            wr.top as f64 / scale,
            (wr.right - wr.left) as f64 / scale,
            (wr.bottom - wr.top) as f64 / scale,
            scale,
        ))
    }

    /// Returns `(left, top, width, height, scale)` in logical DIPs for the monitor containing `(px, py)`.
    pub fn monitor_work_area_at(px: i32, py: i32) -> Option<(f64, f64, f64, f64, f64)> {
        let hmon = unsafe { MonitorFromPoint(POINT { x: px, y: py }, MONITOR_DEFAULTTONEAREST) };
        monitor_work_area_and_scale(hmon)
    }

    /// Returns `(left, top, width, height, scale)` in logical DIPs for the monitor containing `hwnd`.
    pub fn monitor_work_area_for_window(hwnd: isize) -> Option<(f64, f64, f64, f64, f64)> {
        if hwnd == 0 {
            return None;
        }
        let hmon = unsafe { MonitorFromWindow(to_hwnd(hwnd), MONITOR_DEFAULTTONEAREST) };
        monitor_work_area_and_scale(hmon)
    }

    /// Returns the DPI scale factor of `hwnd` (`1.0` fallback).
    pub fn window_dpi_scale(hwnd: isize) -> f64 {
        if hwnd == 0 {
            return 1.0;
        }
        let dpi = unsafe { GetDpiForWindow(to_hwnd(hwnd)) };
        if dpi == 0 {
            1.0
        } else {
            (dpi as f64) / 96.0
        }
    }

    pub fn set_webview_memory_low(window: &WebviewWindow, low: bool) {
        let _ = window.with_webview(move |webview| unsafe {
            let controller = webview.controller();
            if let Ok(core) = controller.CoreWebView2()
                && let Ok(core19) = core.cast::<ICoreWebView2_19>()
            {
                let level = if low {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = core19.SetMemoryUsageTargetLevel(level);
            }
        });
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::WebviewWindow;

    use super::WindowCoverage;

    pub fn window_hwnd(_window: &WebviewWindow) -> Option<isize> {
        None
    }
    pub fn is_window_valid(_hwnd: isize) -> bool {
        true
    }
    pub fn is_window_visible(_hwnd: isize) -> bool {
        true
    }
    pub fn cursor_relative_to_window(_hwnd: isize) -> Option<(f64, f64, (i32, i32))> {
        None
    }
    pub(in crate::shell) fn cursor_sample(_hwnd: isize, _include_client: bool) -> Option<super::CursorSample> {
        None
    }
    pub fn cursor_screen_pos() -> Option<(i32, i32)> {
        None
    }
    pub fn monitor_work_area_at(_px: i32, _py: i32) -> Option<(f64, f64, f64, f64, f64)> {
        None
    }
    pub fn monitor_work_area_for_window(_hwnd: isize) -> Option<(f64, f64, f64, f64, f64)> {
        None
    }
    pub fn window_dpi_scale(_hwnd: isize) -> f64 {
        1.0
    }
    pub fn set_click_through(_hwnd: isize, _ignore: bool) {}
    pub fn is_primary_button_down() -> bool {
        false
    }
    pub fn any_mouse_button_down() -> bool {
        false
    }
    pub fn window_under_pointer() -> Option<isize> {
        None
    }
    pub fn belongs_to_current_process(_hwnd: isize) -> bool {
        false
    }
    pub fn post_mouse_leave(_hwnd: isize) {}
    pub fn raise_topmost(_hwnd: isize) {}
    pub fn top_taskbar_inset(_mon_x: i32, _mon_y: i32, _mon_w: i32, _mon_h: i32) -> i32 {
        0
    }
    pub fn foreground_coverage_on_monitor(
        _own_hwnd: isize,
        _mon_x: i32,
        _mon_y: i32,
        _mon_w: i32,
        _mon_h: i32,
    ) -> (WindowCoverage, Option<isize>) {
        (WindowCoverage::None, None)
    }
    pub fn foreground_window() -> Option<isize> {
        None
    }
    pub fn save_and_focus_window(_own_hwnd: isize) -> Option<isize> {
        None
    }
    pub fn restore_previous_window(_own_hwnd: isize, _prev_hwnd: isize) {}
    pub fn force_dark_tray_menus() {}
    pub fn set_webview_memory_low(_window: &WebviewWindow, _low: bool) {}
}

pub use imp::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_fullscreen_even_when_zoomed_if_frameless() {
        assert_eq!(
            classify_window_coverage(false, true, false, true),
            WindowCoverage::Fullscreen
        );
        assert_eq!(
            classify_window_coverage(true, false, true, false),
            WindowCoverage::Fullscreen
        );
        assert_eq!(
            classify_window_coverage(false, true, true, false),
            WindowCoverage::Fullscreen
        );
    }

    #[test]
    fn classifies_maximized_vs_desktop() {
        assert_eq!(
            classify_window_coverage(false, false, true, true),
            WindowCoverage::Maximized
        );
        assert_eq!(
            classify_window_coverage(false, false, true, false),
            WindowCoverage::None
        );
    }
}
