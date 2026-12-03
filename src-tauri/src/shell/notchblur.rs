//! Native Windows desktop frosting backdrop window behind the notch shell.
//!
//! Mirrors Poni's `notchblur.rs` contract:
//! - On Windows 11 with Composition support (`shaped = true`), binds a
//!   `Windows.UI.Composition` `HostBackdropBrush` + `GaussianBlurEffect` visual
//!   clipped to the notch's exact bottom-rounded or floating-pill geometry via
//!   `CompositionRoundedRectangleGeometry` and `InsetClip` so DWM does not add
//!   rectangular window shadows.
//! - When Composition shaping is unavailable (`shaped = false`), falls back to a
//!   non-rounded `SetWindowCompositionAttribute` acrylic popup inset from the
//!   notch corners by `frost_inset(r)`.
//! - Emits `notch://frost` (`{ on, shaped }`) when Windows Transparency Effects
//!   or Energy Saver state changes so the frontend can gracefully fall back to
//!   `.look-glass`.

use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct FrostStatus {
    pub on: bool,
    pub shaped: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct FrostRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub r: f64,
    pub alpha: f64,
    #[serde(default)]
    pub floating: bool,
}

/// Computes the CSS pixel inset needed to keep an unshaped square blur window
/// cleanly inside a bottom corner rounded to `radius_css`.
pub fn frost_inset(radius_css: f64) -> f64 {
    if radius_css <= 0.0 {
        return 0.0;
    }
    (radius_css - (radius_css - 0.5).max(0.0) * std::f64::consts::FRAC_1_SQRT_2)
        .ceil()
        .max(1.0)
}

#[tauri::command]
pub fn frost_state(state: State<'_, BlurState>) -> FrostStatus {
    state.status()
}

pub use imp::{spawn_blur_thread, BlurState};

#[cfg(windows)]
mod imp {
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::sync::{Arc, Mutex};

    use tauri::{AppHandle, Emitter, Manager};
    use windows::core::{h, implement, Interface, Ref, GUID, HSTRING, PCWSTR};
    use windows::Foundation::{IPropertyValue, PropertyValue};
    use windows::Graphics::Effects::{
        IGraphicsEffect, IGraphicsEffectSource, IGraphicsEffectSource_Impl, IGraphicsEffect_Impl,
    };
    use windows::System::DispatcherQueueController;
    use windows::UI::Composition::Desktop::DesktopWindowTarget;
    use windows::UI::Composition::{
        CompositionBackdropBrush, CompositionEffectBrush, CompositionEffectFactory,
        CompositionEffectSourceParameter, CompositionGeometricClip,
        CompositionRoundedRectangleGeometry, Compositor, ContainerVisual, InsetClip, SpriteVisual,
    };
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WAIT_OBJECT_0, WPARAM};
    use windows::Win32::Graphics::Direct2D::{
        CLSID_D2D1GaussianBlur, D2D1_GAUSSIANBLUR_OPTIMIZATION_BALANCED,
        D2D1_GAUSSIANBLUR_PROP_BORDER_MODE, D2D1_GAUSSIANBLUR_PROP_OPTIMIZATION,
        D2D1_GAUSSIANBLUR_PROP_STANDARD_DEVIATION,
    };
    use windows_numerics::{Vector2, Vector3};
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_EXCLUDED_FROM_PEEK, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress, LoadLibraryW};
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    use windows::Win32::System::Registry::{
        RegGetValueW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
    };
    use windows::Win32::System::Threading::{CreateEventW, SetEvent};
    use windows::Win32::System::WinRT::Composition::ICompositorDesktopInterop;
    use windows::Win32::System::WinRT::Graphics::Direct2D::{
        IGraphicsEffectD2D1Interop, IGraphicsEffectD2D1Interop_Impl,
        GRAPHICS_EFFECT_PROPERTY_MAPPING, GRAPHICS_EFFECT_PROPERTY_MAPPING_DIRECT,
    };
    use windows::Win32::System::WinRT::{
        CreateDispatcherQueueController, DispatcherQueueOptions, DQTAT_COM_NONE,
        DQTYPE_THREAD_CURRENT,
    };
    use windows::Win32::UI::HiDpi::GetDpiForWindow;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect,
        GetWindowRect, IsWindow, IsWindowVisible, MsgWaitForMultipleObjectsEx, PeekMessageW,
        RegisterClassW, SetWindowPos, ShowWindow, TranslateMessage, HWND_TOPMOST, MSG, MWMO_INPUTAVAILABLE,
        PM_REMOVE, QS_ALLINPUT, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_HIDE,
        WNDCLASSW, WS_DISABLED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW,
        WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
    };

    use super::{frost_inset, FrostRect, FrostStatus};
    use crate::shell::{platform_win, NOTCH_WINDOW_LABEL};

    const FROST_POLL_INTERVAL_MS: u32 = 1500;
    const BLUR_RADIUS_CSS_PX: f32 = 18.0;

    #[derive(Debug, Clone, Copy)]
    struct PendingFrost {
        notch_hwnd: isize,
        frost: Option<FrostRect>,
        page_w: Option<f64>,
        zorder_only: bool,
    }

    #[derive(Default)]
    struct BlurShared {
        status: FrostStatus,
        pending: Option<PendingFrost>,
        wake_event: isize,
    }

    #[derive(Clone, Default)]
    pub struct BlurState {
        inner: Arc<Mutex<BlurShared>>,
    }

    impl BlurState {
        pub fn status(&self) -> FrostStatus {
            self.inner.lock().map(|g| g.status).unwrap_or_default()
        }

        pub fn update(&self, notch_hwnd: isize, frost: Option<FrostRect>, page_w: Option<f64>) {
            let wake = if let Ok(mut guard) = self.inner.lock() {
                guard.pending = Some(PendingFrost {
                    notch_hwnd,
                    frost,
                    page_w,
                    zorder_only: false,
                });
                guard.wake_event
            } else {
                0
            };
            signal_event(wake);
        }

        pub fn hide(&self) {
            self.update(0, None, None);
        }

        pub fn sync_zorder(&self, notch_hwnd: isize) {
            let wake = if let Ok(mut guard) = self.inner.lock() {
                if let Some(prev) = guard.pending {
                    guard.pending = Some(PendingFrost {
                        notch_hwnd,
                        ..prev
                    });
                } else {
                    guard.pending = Some(PendingFrost {
                        notch_hwnd,
                        frost: None,
                        page_w: None,
                        zorder_only: true,
                    });
                }
                guard.wake_event
            } else {
                0
            };
            signal_event(wake);
        }

        fn set_wake_event(&self, handle: isize) {
            if let Ok(mut guard) = self.inner.lock() {
                guard.wake_event = handle;
            }
        }

        fn take_pending(&self) -> Option<PendingFrost> {
            self.inner.lock().ok().and_then(|mut g| g.pending.take())
        }

        fn set_status(&self, status: FrostStatus) -> bool {
            if let Ok(mut guard) = self.inner.lock()
                && guard.status != status
            {
                guard.status = status;
                return true;
            }
            false
        }
    }

    fn signal_event(raw: isize) {
        if raw == 0 {
            return;
        }
        unsafe {
            let _ = SetEvent(windows::Win32::Foundation::HANDLE(raw as *mut c_void));
        }
    }

    #[implement(IGraphicsEffect, IGraphicsEffectSource, IGraphicsEffectD2D1Interop)]
    struct GaussianBlurEffect {
        name: RefCell<HSTRING>,
        source: IGraphicsEffectSource,
        blur_amount: f32,
        optimization: u32,
        border_mode: u32,
    }

    impl IGraphicsEffect_Impl for GaussianBlurEffect_Impl {
        fn Name(&self) -> windows::core::Result<HSTRING> {
            Ok(self.name.borrow().clone())
        }

        fn SetName(&self, name: &HSTRING) -> windows::core::Result<()> {
            *self.name.borrow_mut() = name.clone();
            Ok(())
        }
    }

    impl IGraphicsEffectSource_Impl for GaussianBlurEffect_Impl {}

    impl IGraphicsEffectD2D1Interop_Impl for GaussianBlurEffect_Impl {
        fn GetEffectId(&self) -> windows::core::Result<GUID> {
            Ok(CLSID_D2D1GaussianBlur)
        }

        fn GetNamedPropertyMapping(
            &self,
            name: &PCWSTR,
            index: *mut u32,
            mapping: *mut GRAPHICS_EFFECT_PROPERTY_MAPPING,
        ) -> windows::core::Result<()> {
            let prop_name = unsafe { name.to_string().unwrap_or_default() };
            let prop_idx = match prop_name.as_str() {
                "BlurAmount" => D2D1_GAUSSIANBLUR_PROP_STANDARD_DEVIATION.0 as u32,
                "Optimization" => D2D1_GAUSSIANBLUR_PROP_OPTIMIZATION.0 as u32,
                "BorderMode" => D2D1_GAUSSIANBLUR_PROP_BORDER_MODE.0 as u32,
                _ => return Err(windows::core::Error::from(windows::Win32::Foundation::E_INVALIDARG)),
            };
            unsafe {
                if !index.is_null() {
                    *index = prop_idx;
                }
                if !mapping.is_null() {
                    *mapping = GRAPHICS_EFFECT_PROPERTY_MAPPING_DIRECT;
                }
            }
            Ok(())
        }

        fn GetPropertyCount(&self) -> windows::core::Result<u32> {
            Ok(3)
        }

        fn GetProperty(&self, index: u32) -> windows::core::Result<IPropertyValue> {
            match index {
                0 => PropertyValue::CreateSingle(self.blur_amount)?.cast(),
                1 => PropertyValue::CreateUInt32(self.optimization)?.cast(),
                2 => PropertyValue::CreateUInt32(self.border_mode)?.cast(),
                _ => Err(windows::core::Error::from(windows::Win32::Foundation::E_INVALIDARG)),
            }
        }

        fn GetSource(&self, index: u32) -> windows::core::Result<IGraphicsEffectSource> {
            if index == 0 {
                Ok(self.source.clone())
            } else {
                Err(windows::core::Error::from(windows::Win32::Foundation::E_INVALIDARG))
            }
        }

        fn GetSourceCount(&self) -> windows::core::Result<u32> {
            Ok(1)
        }
    }

    struct CompositionBlur {
        _queue: DispatcherQueueController,
        compositor: Compositor,
        _target: DesktopWindowTarget,
        root: ContainerVisual,
        _root_clip: InsetClip,
        visual: SpriteVisual,
        geometry: CompositionRoundedRectangleGeometry,
        _clip: CompositionGeometricClip,
        _factory: CompositionEffectFactory,
        _brush: CompositionEffectBrush,
        _backdrop: CompositionBackdropBrush,
    }

    impl CompositionBlur {
        fn new(hwnd: HWND) -> windows::core::Result<Self> {
            let options = DispatcherQueueOptions {
                dwSize: size_of::<DispatcherQueueOptions>() as u32,
                threadType: DQTYPE_THREAD_CURRENT,
                apartmentType: DQTAT_COM_NONE,
            };
            let queue = unsafe { CreateDispatcherQueueController(options)? };
            let compositor = Compositor::new()?;
            let interop: ICompositorDesktopInterop = compositor.cast()?;
            let target = unsafe { interop.CreateDesktopWindowTarget(hwnd, false)? };

            let root = compositor.CreateContainerVisual()?;
            let root_clip = compositor.CreateInsetClip()?;
            root.SetClip(&root_clip)?;
            target.SetRoot(&root)?;

            let backdrop = compositor.CreateHostBackdropBrush()?;
            let source_param = CompositionEffectSourceParameter::Create(h!("backdrop"))?;
            let effect: IGraphicsEffect = GaussianBlurEffect {
                name: RefCell::new(HSTRING::from("NotchGaussianBlur")),
                source: source_param.cast()?,
                blur_amount: BLUR_RADIUS_CSS_PX,
                optimization: D2D1_GAUSSIANBLUR_OPTIMIZATION_BALANCED.0 as u32,
                border_mode: 1, // D2D1_BORDER_MODE_HARD
            }
            .into();

            let factory = compositor.CreateEffectFactory(&effect)?;
            let brush = factory.CreateBrush()?;
            brush.SetSourceParameter(h!("backdrop"), &backdrop)?;

            let geometry = compositor.CreateRoundedRectangleGeometry()?;
            let clip = compositor.CreateGeometricClip()?;
            clip.SetGeometry(&geometry)?;

            let visual = compositor.CreateSpriteVisual()?;
            visual.SetBrush(&brush)?;
            visual.SetClip(&clip)?;
            root.Children()?.InsertAtTop(&visual)?;

            Ok(Self {
                _queue: queue,
                compositor,
                _target: target,
                root,
                _root_clip: root_clip,
                visual,
                geometry,
                _clip: clip,
                _factory: factory,
                _brush: brush,
                _backdrop: backdrop,
            })
        }

        fn update_geometry(&self, geom: GeometryParams) {
            let w = geom.visible_w.max(1.0);
            let vh = geom.visible_h.max(1.0);
            let th = geom.total_h.max(vh);
            let r = geom
                .radius
                .clamp(0.0, (w * 0.5).min(if geom.floating { th * 0.5 } else { th }));

            let _ = self.root.SetSize(Vector2 { X: w, Y: vh });
            let _ = self.root.SetOpacity(geom.alpha.clamp(0.0, 1.0));

            // Anchored mode slices off top rounded corners above y = 0 via `root`'s InsetClip.
            let top_pad = if geom.floating { 0.0 } else { r };
            let geom_h = (th + top_pad).max(1.0);
            let _ = self.visual.SetOffset(Vector3 {
                X: 0.0,
                Y: -geom.clip_top - top_pad,
                Z: 0.0,
            });
            let _ = self.visual.SetSize(Vector2 { X: w, Y: geom_h });
            let _ = self.geometry.SetSize(Vector2 { X: w, Y: geom_h });
            let _ = self.geometry.SetCornerRadius(Vector2 { X: r, Y: r });
            let _ = &self.compositor;
        }
    }

    struct GeometryParams {
        visible_w: f32,
        visible_h: f32,
        clip_top: f32,
        total_h: f32,
        radius: f32,
        floating: bool,
        alpha: f32,
    }

    #[repr(C)]
    struct AccentPolicy {
        accent_state: u32,
        accent_flags: u32,
        gradient_color: u32,
        animation_id: u32,
    }

    #[repr(C)]
    struct WindowCompositionAttribData {
        attrib: u32,
        pv_data: *mut c_void,
        cb_data: usize,
    }

    type SetWindowCompositionAttributeFn =
        unsafe extern "system" fn(HWND, *mut WindowCompositionAttribData) -> i32;

    fn load_set_window_composition_attribute() -> Option<SetWindowCompositionAttributeFn> {
        unsafe {
            let user32 = LoadLibraryW(windows::core::w!("user32.dll")).ok()?;
            let proc = GetProcAddress(
                user32,
                windows::core::s!("SetWindowCompositionAttribute"),
            )?;
            Some(std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                SetWindowCompositionAttributeFn,
            >(proc))
        }
    }

    fn apply_acrylic_fallback(hwnd: HWND, alpha: f64) {
        let Some(set_wca) = load_set_window_composition_attribute() else {
            return;
        };
        let a = ((alpha.clamp(0.0, 1.0) * 6.0).round() as u32).clamp(1, 12);
        // Subtle 0xAABBGGRR dark tint so CSS overlay controls final look/warmth.
        let gradient = (a << 24) | 0x0016_1212;
        let mut policy = AccentPolicy {
            accent_state: 4, // ACCENT_ENABLE_ACRYLICBLURBEHIND
            accent_flags: 0,
            gradient_color: gradient,
            animation_id: 0,
        };
        let mut data = WindowCompositionAttribData {
            attrib: 19, // WCA_ACCENT_POLICY
            pv_data: (&raw mut policy).cast(),
            cb_data: size_of::<AccentPolicy>(),
        };
        unsafe {
            let _ = set_wca(hwnd, &mut data);
        }
    }

    fn is_windows_11() -> bool {
        let mut buf = [0u16; 32];
        let mut len = (buf.len() * size_of::<u16>()) as u32;
        let ok = unsafe {
            RegGetValueW(
                HKEY_LOCAL_MACHINE,
                windows::core::w!("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"),
                windows::core::w!("CurrentBuildNumber"),
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr().cast()),
                Some(&mut len),
            )
            .is_ok()
        };
        if !ok {
            return false;
        }
        let nul = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..nul])
            .trim()
            .parse::<u32>()
            .map(|build| build >= 22000)
            .unwrap_or(false)
    }

    fn is_transparency_enabled() -> bool {
        let mut val: u32 = 1;
        let mut len = size_of::<u32>() as u32;
        let ok = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
                windows::core::w!("EnableTransparency"),
                RRF_RT_REG_DWORD,
                None,
                Some((&raw mut val).cast()),
                Some(&mut len),
            )
            .is_ok()
        };
        if !ok {
            true
        } else {
            val != 0
        }
    }

    fn is_energy_saver_on() -> bool {
        let mut sps = SYSTEM_POWER_STATUS::default();
        unsafe {
            if GetSystemPowerStatus(&mut sps).is_ok() {
                sps.SystemStatusFlag != 0
            } else {
                false
            }
        }
    }

    fn windows_frost_allowed() -> bool {
        is_transparency_enabled() && !is_energy_saver_on()
    }

    unsafe extern "system" fn blur_wndproc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    fn create_blur_window(use_composition: bool) -> Option<HWND> {
        unsafe {
            let hinstance = GetModuleHandleW(None).ok()?;
            let class_name = if use_composition {
                windows::core::w!("TonznookNotchBlurComp")
            } else {
                windows::core::w!("TonznookNotchBlurAcrylic")
            };
            let wc = WNDCLASSW {
                lpfnWndProc: Some(blur_wndproc),
                hInstance: hinstance.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);

            let mut ex_style =
                WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST;
            if use_composition {
                ex_style |= WS_EX_NOREDIRECTIONBITMAP;
            }

            let hwnd = CreateWindowExW(
                ex_style,
                class_name,
                windows::core::w!("TonznookBlur"),
                WS_POPUP | WS_DISABLED,
                0,
                0,
                1,
                1,
                None,
                None,
                Some(hinstance.into()),
                None,
            )
            .ok()?;

            let exclude: u32 = 1;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_EXCLUDED_FROM_PEEK,
                (&raw const exclude).cast(),
                size_of::<u32>() as u32,
            );
            if !use_composition {
                let corner = DWMWCP_DONOTROUND.0 as u32;
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    (&raw const corner).cast(),
                    size_of::<u32>() as u32,
                );
            }
            Some(hwnd)
        }
    }

    pub fn spawn_blur_thread(app: AppHandle, state: BlurState) {
        std::thread::Builder::new()
            .name("tonznook-blur".into())
            .spawn(move || run_blur_loop(app, state))
            .expect("failed to spawn notchblur thread");
    }

    fn run_blur_loop(app: AppHandle, state: BlurState) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }

        let wake = unsafe { CreateEventW(None, false, false, None).ok() };
        if let Some(ev) = wake {
            state.set_wake_event(ev.0 as isize);
        }

        let mut comp: Option<CompositionBlur> = None;
        let mut blur_hwnd: Option<HWND> = None;
        let mut shaped = false;

        if is_windows_11()
            && let Some(hwnd) = create_blur_window(true)
        {
            match CompositionBlur::new(hwnd) {
                Ok(c) => {
                    comp = Some(c);
                    blur_hwnd = Some(hwnd);
                    shaped = true;
                }
                Err(_) => unsafe {
                    let _ = DestroyWindow(hwnd);
                },
            }
        }

        if blur_hwnd.is_none() {
            blur_hwnd = create_blur_window(false);
            shaped = false;
        }

        let mut active_frost: Option<(isize, FrostRect, Option<f64>)> = None;
        let mut visible = false;

        let update_status = |on: bool, shaped_flag: bool| {
            let st = FrostStatus {
                on,
                shaped: on && shaped_flag,
            };
            if state.set_status(st) {
                let _ = app.emit("notch://frost", st);
            }
        };

        let mut allowed = blur_hwnd.is_some() && windows_frost_allowed();
        update_status(allowed, shaped);

        loop {
            // Drain Win32 messages so DispatcherQueue/Composition commits smoothly.
            let mut msg = MSG::default();
            while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() } {
                unsafe {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }

            let next_allowed = blur_hwnd.is_some() && windows_frost_allowed();
            if next_allowed != allowed {
                allowed = next_allowed;
                update_status(allowed, shaped);
                if !allowed && visible && let Some(bh) = blur_hwnd {
                    unsafe {
                        let _ = ShowWindow(bh, SW_HIDE);
                    }
                    visible = false;
                }
            }

            if let Some(req) = state.take_pending() {
                if req.zorder_only {
                    if visible
                        && allowed
                        && let Some(bh) = blur_hwnd
                        && let Some((notch_hwnd, frost, page_w)) = active_frost
                    {
                        apply_frost_window(
                            bh,
                            comp.as_ref(),
                            shaped,
                            notch_hwnd,
                            frost,
                            page_w,
                            &mut visible,
                        );
                    }
                } else if req.notch_hwnd == 0 || req.frost.is_none() {
                    active_frost = None;
                    if visible && let Some(bh) = blur_hwnd {
                        unsafe {
                            let _ = ShowWindow(bh, SW_HIDE);
                        }
                        visible = false;
                    }
                } else if let Some(frost) = req.frost {
                    active_frost = Some((req.notch_hwnd, frost, req.page_w));
                    if allowed && let Some(bh) = blur_hwnd {
                        apply_frost_window(
                            bh,
                            comp.as_ref(),
                            shaped,
                            req.notch_hwnd,
                            frost,
                            req.page_w,
                            &mut visible,
                        );
                    } else if visible && let Some(bh) = blur_hwnd {
                        unsafe {
                            let _ = ShowWindow(bh, SW_HIDE);
                        }
                        visible = false;
                    }
                }
            }

            if let Some(bh) = blur_hwnd
                && visible
                && let Some(win) = app.get_webview_window(NOTCH_WINDOW_LABEL)
                && let Some(nh) = platform_win::window_hwnd(&win)
                && !platform_win::is_window_visible(nh)
            {
                unsafe {
                    let _ = ShowWindow(bh, SW_HIDE);
                }
                visible = false;
            }

            let handles = wake.as_ref().map(|h| [*h]);
            unsafe {
                let res = MsgWaitForMultipleObjectsEx(
                    handles.as_ref().map(|a| &a[..]),
                    FROST_POLL_INTERVAL_MS,
                    QS_ALLINPUT,
                    MWMO_INPUTAVAILABLE,
                );
                let _ = res == WAIT_OBJECT_0;
            }
        }

        #[allow(unreachable_code)]
        unsafe {
            CoUninitialize();
        }
    }

    fn apply_frost_window(
        blur_hwnd: HWND,
        comp: Option<&CompositionBlur>,
        shaped: bool,
        notch_hwnd_raw: isize,
        frost: FrostRect,
        page_w: Option<f64>,
        visible: &mut bool,
    ) {
        if notch_hwnd_raw == 0 || frost.w < 1.0 || frost.h < 1.0 || frost.alpha <= 0.01 {
            if *visible {
                unsafe {
                    let _ = ShowWindow(blur_hwnd, SW_HIDE);
                }
                *visible = false;
            }
            return;
        }

        let notch_hwnd = HWND(notch_hwnd_raw as *mut c_void);
        if !unsafe { IsWindow(Some(notch_hwnd)).as_bool() }
            || !unsafe { IsWindowVisible(notch_hwnd).as_bool() }
        {
            if *visible {
                unsafe {
                    let _ = ShowWindow(blur_hwnd, SW_HIDE);
                }
                *visible = false;
            }
            return;
        }

        let mut win_rect = RECT::default();
        let mut client_rect = RECT::default();
        unsafe {
            if GetWindowRect(notch_hwnd, &mut win_rect).is_err()
                || GetClientRect(notch_hwnd, &mut client_rect).is_err()
            {
                return;
            }
        }

        let client_w = (client_rect.right - client_rect.left) as f64;
        let scale = if let Some(pw) = page_w
            && pw > 1.0
            && client_w > 1.0
        {
            client_w / pw
        } else {
            let dpi = unsafe { GetDpiForWindow(notch_hwnd) };
            if dpi == 0 {
                1.0
            } else {
                (dpi as f64) / 96.0
            }
        };

        let inset_css = if shaped {
            0.0
        } else {
            frost_inset(frost.r.min(16.0))
        };
        let top_inset_css = if !shaped && frost.floating {
            inset_css
        } else {
            0.0
        };

        let adj_x = frost.x + inset_css;
        let adj_y = frost.y + top_inset_css;
        let adj_w = (frost.w - inset_css * 2.0).max(0.0);
        let adj_h = (frost.h - top_inset_css - inset_css).max(0.0);

        if adj_w < 1.0 || adj_h < 1.0 {
            if *visible {
                unsafe {
                    let _ = ShowWindow(blur_hwnd, SW_HIDE);
                }
                *visible = false;
            }
            return;
        }

        let px_x = win_rect.left + (adj_x * scale).round() as i32;
        let px_y = win_rect.top + (adj_y * scale).round() as i32;
        let px_w = (adj_w * scale).round() as i32;
        let px_h = (adj_h * scale).round() as i32;

        // Clamp top edge to notch window top so autohide/tuck slide never leaks above display.
        let visible_y = px_y.max(win_rect.top);
        let clip_top_px = (visible_y - px_y).max(0);
        let visible_h = (px_h - clip_top_px).max(0);

        if px_w <= 1 || visible_h <= 1 {
            if *visible {
                unsafe {
                    let _ = ShowWindow(blur_hwnd, SW_HIDE);
                }
                *visible = false;
            }
            return;
        }

        if let Some(c) = comp
            && shaped
        {
            c.update_geometry(GeometryParams {
                visible_w: px_w as f32,
                visible_h: visible_h as f32,
                clip_top: clip_top_px as f32,
                total_h: px_h as f32,
                radius: (frost.r * scale) as f32,
                floating: frost.floating,
                alpha: frost.alpha as f32,
            });
        } else {
            apply_acrylic_fallback(blur_hwnd, frost.alpha);
        }

        unsafe {
            let _ = SetWindowPos(
                blur_hwnd,
                Some(notch_hwnd),
                px_x,
                visible_y,
                px_w,
                visible_h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
        *visible = true;
    }

    #[allow(dead_code)]
    fn _unused_types(_p: POINT, _ref: Ref<'_, IGraphicsEffectSource>, _topmost: HWND) {
        let _ = HWND_TOPMOST;
        let _ = SWP_NOMOVE;
        let _ = SWP_NOSIZE;
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::AppHandle;

    use super::{FrostRect, FrostStatus};

    #[derive(Clone, Default)]
    pub struct BlurState;

    impl BlurState {
        pub fn status(&self) -> FrostStatus {
            FrostStatus {
                on: false,
                shaped: false,
            }
        }

        pub fn update(&self, _notch_hwnd: isize, _frost: Option<FrostRect>, _page_w: Option<f64>) {}

        pub fn hide(&self) {}

        pub fn sync_zorder(&self, _notch_hwnd: isize) {}
    }

    pub fn spawn_blur_thread(_app: AppHandle, _state: BlurState) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frost_inset_matches_poni_corner_math() {
        assert_eq!(frost_inset(0.0), 0.0);
        assert_eq!(frost_inset(12.0), 4.0);
        assert_eq!(frost_inset(16.0), 6.0);
    }
}
