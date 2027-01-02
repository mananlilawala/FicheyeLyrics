use serde::Serialize;
use tauri::WebviewWindow;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub label: String,
    pub device_name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
}

#[cfg(windows)]
pub mod win {
    use super::*;
    use windows::core::s;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, ScreenToClient, HDC, HMONITOR, MONITORINFOEXW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowA, FindWindowExA, GetCursorPos, GetDesktopWindow,
        GetWindowLongPtrW, SendMessageTimeoutA, SetParent, SetWindowLongPtrW, SetWindowPos,
        ShowWindow, GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM, HWND_TOPMOST, SMTO_NORMAL, SW_HIDE,
        SW_SHOWNOACTIVATE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW, WS_CAPTION, WS_CHILD, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TRANSPARENT, WS_POPUP, WS_THICKFRAME,
    };

    const MONITORINFOF_PRIMARY: u32 = 1;

    unsafe extern "system" fn enum_monitor_cb(
        hmon: HMONITOR,
        _hdc: HDC,
        _lprc: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let list = &mut *(lparam.0 as *mut Vec<MonitorInfo>);
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut info.monitorInfo as *mut _ as *mut _).as_bool() {
            let r = info.monitorInfo.rcMonitor;
            let is_primary = (info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY) != 0;
            let len = info
                .szDevice
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(info.szDevice.len());
            let device_name = String::from_utf16_lossy(&info.szDevice[..len]);
            let w = r.right - r.left;
            let h = r.bottom - r.top;
            let idx = list.len();
            list.push(MonitorInfo {
                index: idx,
                label: if is_primary {
                    format!("Display {} — {}×{} (Primary)", idx + 1, w, h)
                } else {
                    format!("Display {} — {}×{}", idx + 1, w, h)
                },
                device_name,
                x: r.left,
                y: r.top,
                width: w,
                height: h,
                is_primary,
            });
        }
        BOOL(1)
    }

    pub fn enumerate_monitors() -> Vec<MonitorInfo> {
        let mut list: Vec<MonitorInfo> = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(
                HDC::default(),
                None,
                Some(enum_monitor_cb),
                LPARAM(&mut list as *mut Vec<MonitorInfo> as isize),
            );
        }
        // Sort so primary monitor is always index 0, then left-to-right
        list.sort_by(|a, b| {
            b.is_primary
                .cmp(&a.is_primary)
                .then(a.x.cmp(&b.x))
                .then(a.y.cmp(&b.y))
        });
        for (i, m) in list.iter_mut().enumerate() {
            m.index = i;
            m.label = if m.is_primary {
                format!("Display {} — {}×{} (Primary)", i + 1, m.width, m.height)
            } else {
                format!("Display {} — {}×{}", i + 1, m.width, m.height)
            };
        }
        list
    }

    pub fn pick_monitor(target_monitor: Option<usize>) -> Option<MonitorInfo> {
        let mons = enumerate_monitors();
        if mons.is_empty() {
            return None;
        }
        if let Some(idx) = target_monitor {
            if let Some(m) = mons.get(idx) {
                return Some(m.clone());
            }
        }
        mons.into_iter().next()
    }

    unsafe extern "system" fn find_worker_w(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let shell_view = FindWindowExA(hwnd, HWND::default(), s!("SHELLDLL_DefView"), None);
        if shell_view.is_ok() && !shell_view.unwrap().0.is_null() {
            // Classic Windows 10/11: sibling WorkerW right after the host of SHELLDLL_DefView
            if let Ok(worker) = FindWindowExA(HWND::default(), hwnd, s!("WorkerW"), None) {
                if !worker.0.is_null() {
                    let target = &mut *(lparam.0 as *mut HWND);
                    *target = worker;
                    return BOOL(0);
                }
            }
            // Windows 11 24H2+: WorkerW can be a direct child of Progman behind SHELLDLL_DefView
            if let Ok(progman) = FindWindowA(s!("Progman"), None) {
                if let Ok(worker) = FindWindowExA(progman, HWND::default(), s!("WorkerW"), None) {
                    if !worker.0.is_null() {
                        let target = &mut *(lparam.0 as *mut HWND);
                        *target = worker;
                        return BOOL(0);
                    }
                }
            }
        }
        BOOL(1)
    }

    fn find_wallpaper_host() -> Result<HWND, String> {
        unsafe {
            let progman = FindWindowA(s!("Progman"), None)
                .map_err(|e| format!("FindWindow Progman failed: {e}"))?;

            let mut result: usize = 0;
            let _ = SendMessageTimeoutA(
                progman,
                0x052C,
                WPARAM(0xD),
                LPARAM(0x1),
                SMTO_NORMAL,
                1000,
                Some(&mut result),
            );

            let mut worker_w = HWND::default();
            let _ = EnumWindows(
                Some(find_worker_w),
                LPARAM(&mut worker_w as *mut HWND as isize),
            );

            if !worker_w.0.is_null() {
                Ok(worker_w)
            } else {
                Ok(progman)
            }
        }
    }

    fn get_window_hwnd(window: &WebviewWindow) -> Option<HWND> {
        let raw = window.hwnd().ok()?;
        Some(HWND(raw.0))
    }

    /// Computes window position relative to the parent host (client coords for WorkerW/Progman,
    /// screen coords for detached window).
    fn compute_rect_in_host(host: Option<HWND>, mon: &MonitorInfo) -> (i32, i32, i32, i32) {
        if let Some(h) = host {
            let mut pt = POINT { x: mon.x, y: mon.y };
            unsafe {
                let _ = ScreenToClient(h, &mut pt);
            }
            (pt.x, pt.y, mon.width, mon.height)
        } else {
            (mon.x, mon.y, mon.width, mon.height)
        }
    }

    /// Parents the wallpaper WebView window into the desktop WorkerW layer
    /// strictly bounded to the selected monitor (never spanning across bezels).
    pub fn attach_as_wallpaper(
        window: &WebviewWindow,
        target_monitor: Option<usize>,
    ) -> Result<(), String> {
        let hwnd = get_window_hwnd(window).ok_or("Could not get wallpaper HWND")?;
        let host = find_wallpaper_host()?;
        let mon = pick_monitor(target_monitor).ok_or("No displays detected")?;

        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let new_style = (style
                & !(WS_CAPTION.0 as isize)
                & !(WS_THICKFRAME.0 as isize)
                & !(WS_POPUP.0 as isize))
                | (WS_CHILD.0 as isize);
            SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);

            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let new_ex_style = ex_style
                | (WS_EX_TOOLWINDOW.0 as isize)
                | (WS_EX_NOACTIVATE.0 as isize)
                | (WS_EX_TRANSPARENT.0 as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);

            let _ = SetParent(hwnd, host);

            let (x, y, w, h) = compute_rect_in_host(Some(host), &mon);
            let _ = SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                x,
                y,
                w,
                h,
                SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
            );
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        }
        Ok(())
    }

    pub fn reposition_on_monitor(
        window: &WebviewWindow,
        target_monitor: Option<usize>,
        attached: bool,
    ) {
        let Some(hwnd) = get_window_hwnd(window) else {
            return;
        };
        let Some(mon) = pick_monitor(target_monitor) else {
            return;
        };
        unsafe {
            let host = if attached {
                find_wallpaper_host().ok()
            } else {
                None
            };
            let (x, y, w, h) = compute_rect_in_host(host, &mon);
            let _ = SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                x,
                y,
                w,
                h,
                SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    pub fn detach_from_wallpaper(window: &WebviewWindow, target_monitor: Option<usize>) {
        if let Some(hwnd) = get_window_hwnd(window) {
            unsafe {
                let desktop = GetDesktopWindow();
                let _ = SetParent(hwnd, desktop);
                let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
                let new_style = (style & !(WS_CHILD.0 as isize)) | (WS_POPUP.0 as isize);
                SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);
                if let Some(mon) = pick_monitor(target_monitor) {
                    let _ = SetWindowPos(
                        hwnd,
                        HWND_BOTTOM,
                        mon.x,
                        mon.y,
                        mon.width,
                        mon.height,
                        SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    );
                }
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }

    pub fn set_wallpaper_visible(window: &WebviewWindow, visible: bool) {
        if let Some(hwnd) = get_window_hwnd(window) {
            unsafe {
                let _ = ShowWindow(hwnd, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
            }
        }
    }

    /// Toggles the wallpaper window cleanly between borderless topmost Fullscreen
    /// and background desktop wallpaper mode (behind icons via WorkerW).
    pub fn set_fullscreen(
        window: &WebviewWindow,
        target_monitor: Option<usize>,
        fullscreen: bool,
        attach_when_exit: bool,
    ) {
        let Some(hwnd) = get_window_hwnd(window) else {
            return;
        };
        let Some(mon) = pick_monitor(target_monitor) else {
            return;
        };
        if fullscreen {
            unsafe {
                let desktop = GetDesktopWindow();
                let _ = SetParent(hwnd, desktop);
                let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
                let new_style = (style
                    & !(WS_CAPTION.0 as isize)
                    & !(WS_THICKFRAME.0 as isize)
                    & !(WS_CHILD.0 as isize))
                    | (WS_POPUP.0 as isize);
                SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);

                let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                let new_ex_style =
                    (ex_style | (WS_EX_TOOLWINDOW.0 as isize) | (WS_EX_NOACTIVATE.0 as isize))
                        & !(WS_EX_TRANSPARENT.0 as isize);
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);

                let _ = SetWindowPos(
                    hwnd,
                    HWND_TOPMOST,
                    mon.x,
                    mon.y,
                    mon.width,
                    mon.height,
                    SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
                );
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
        } else if attach_when_exit {
            let _ = attach_as_wallpaper(window, target_monitor);
        } else {
            detach_from_wallpaper(window, target_monitor);
            set_wallpaper_visible(window, true);
        }
    }

    /// Places the Hyprland-style hover pill at the top center of the chosen monitor
    /// using the monitor's actual DPI scale factor so it is never clipped on 125–200% displays.
    pub fn position_pill(window: &WebviewWindow, target_monitor: Option<usize>) {
        let Some(hwnd) = get_window_hwnd(window) else {
            return;
        };
        let Some(mon) = pick_monitor(target_monitor) else {
            return;
        };
        let scale = window.scale_factor().unwrap_or(1.0).clamp(1.0, 3.0);
        let pill_w = (660.0 * scale).round() as i32;
        let pill_h = (132.0 * scale).round() as i32;
        let x = mon.x + (mon.width - pill_w) / 2;
        let y = mon.y;
        unsafe {
            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let new_ex_style = ex_style
                | (WS_EX_TOOLWINDOW.0 as isize)
                | (WS_EX_NOACTIVATE.0 as isize)
                | (WS_EX_TRANSPARENT.0 as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                x,
                y,
                pill_w,
                pill_h,
                SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
            );
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        }
        let _ = window.set_ignore_cursor_events(true);
    }

    pub fn set_click_through(window: &WebviewWindow, ignore: bool) {
        let _ = window.set_ignore_cursor_events(ignore);
        let Some(hwnd) = get_window_hwnd(window) else {
            return;
        };
        unsafe {
            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let new_ex_style = if ignore {
                ex_style | (WS_EX_TRANSPARENT.0 as isize)
            } else {
                ex_style & !(WS_EX_TRANSPARENT.0 as isize)
            };
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    pub fn get_cursor_pos() -> Option<(i32, i32)> {
        let mut pt = POINT::default();
        unsafe {
            if GetCursorPos(&mut pt).is_ok() {
                Some((pt.x, pt.y))
            } else {
                None
            }
        }
    }

    #[cfg(test)]
    pub fn is_cursor_in_pill_zone(target_monitor: Option<usize>, expanded: bool, scale: f64) -> bool {
        let Some(mon) = pick_monitor(target_monitor) else {
            return false;
        };
        let Some(pt) = get_cursor_pos() else {
            return false;
        };
        super::check_pill_zone(&mon, pt, expanded, scale).inside
    }
}

pub fn list_monitors() -> Vec<MonitorInfo> {
    #[cfg(windows)]
    {
        win::enumerate_monitors()
    }
    #[cfg(not(windows))]
    {
        vec![MonitorInfo {
            index: 0,
            label: "Display 1 (Primary)".to_string(),
            device_name: "PRIMARY".to_string(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            is_primary: true,
        }]
    }
}

pub fn attach(window: &WebviewWindow, target_monitor: Option<usize>) -> Result<(), String> {
    #[cfg(windows)]
    {
        win::attach_as_wallpaper(window, target_monitor)
    }
    #[cfg(not(windows))]
    {
        let _ = (window, target_monitor);
        Ok(())
    }
}

pub fn reposition(window: &WebviewWindow, target_monitor: Option<usize>, attached: bool) {
    #[cfg(windows)]
    {
        win::reposition_on_monitor(window, target_monitor, attached);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, target_monitor, attached);
    }
}

pub fn detach(window: &WebviewWindow, target_monitor: Option<usize>) {
    #[cfg(windows)]
    {
        win::detach_from_wallpaper(window, target_monitor);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, target_monitor);
    }
}

pub fn set_visible(window: &WebviewWindow, visible: bool) {
    #[cfg(windows)]
    {
        win::set_wallpaper_visible(window, visible);
    }
    #[cfg(not(windows))]
    {
        if visible {
            let _ = window.show();
        } else {
            let _ = window.hide();
        }
    }
}

pub fn keep_bottom(window: &WebviewWindow, target_monitor: Option<usize>, attached: bool) {
    reposition(window, target_monitor, attached);
}

pub fn set_fullscreen(
    window: &WebviewWindow,
    target_monitor: Option<usize>,
    fullscreen: bool,
    attach_when_exit: bool,
) {
    #[cfg(windows)]
    {
        win::set_fullscreen(window, target_monitor, fullscreen, attach_when_exit);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, target_monitor, fullscreen, attach_when_exit);
    }
}

pub fn position_pill(window: &WebviewWindow, target_monitor: Option<usize>) {
    #[cfg(windows)]
    {
        win::position_pill(window, target_monitor);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, target_monitor);
    }
}

pub fn set_click_through(window: &WebviewWindow, ignore: bool) {
    #[cfg(windows)]
    {
        win::set_click_through(window, ignore);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, ignore);
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PillZoneCheck {
    pub inside: bool,
    pub near_top: bool,
}

pub fn get_cursor_pos() -> Option<(i32, i32)> {
    #[cfg(windows)]
    {
        win::get_cursor_pos()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn get_target_monitor(target_monitor: Option<usize>) -> Option<MonitorInfo> {
    #[cfg(windows)]
    {
        win::pick_monitor(target_monitor)
    }
    #[cfg(not(windows))]
    {
        let _ = target_monitor;
        None
    }
}

pub fn check_pill_zone(
    mon: &MonitorInfo,
    pt: (i32, i32),
    expanded: bool,
    scale: f64,
) -> PillZoneCheck {
    let s = scale.clamp(1.0, 3.0);
    let cx = mon.x + mon.width / 2;
    let near_top_h = (80.0 * s).round() as i32;
    let near_top = pt.1 >= mon.y && pt.1 <= mon.y + near_top_h;

    let inside = if expanded {
        let half_w = (264.0 * s).round() as i32;
        let h = (66.0 * s).round() as i32;
        pt.1 >= mon.y && pt.1 <= mon.y + h && (pt.0 - cx).abs() <= half_w
    } else {
        // Strictly match the visible 84px top-edge nub so clicking browser tabs never triggers the pill
        let half_w = (46.0 * s).round() as i32;
        let h = (7.0 * s).round() as i32;
        pt.1 >= mon.y && pt.1 <= mon.y + h && (pt.0 - cx).abs() <= half_w
    };
    PillZoneCheck { inside, near_top }
}

#[cfg(test)]
pub fn is_cursor_in_pill_zone(target_monitor: Option<usize>, expanded: bool, scale: f64) -> bool {
    #[cfg(windows)]
    {
        win::is_cursor_in_pill_zone(target_monitor, expanded, scale)
    }
    #[cfg(not(windows))]
    {
        let _ = (target_monitor, expanded, scale);
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn check_pill_zone_detects_inside_and_near_top() {
        let mon = MonitorInfo {
            index: 0,
            label: "Display 1".to_string(),
            device_name: "DISPLAY1".to_string(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            is_primary: true,
        };
        assert!(check_pill_zone(&mon, (960, 5), false, 1.0).inside);
        let near = check_pill_zone(&mon, (960, 50), false, 1.0);
        assert!(!near.inside);
        assert!(near.near_top);
        let far = check_pill_zone(&mon, (960, 500), false, 1.0);
        assert!(!far.inside);
        assert!(!far.near_top);
    }

    #[test]
    #[ignore]
    fn bench_pill_idle_polling_before_after() {
        // Simulates 10 seconds of idle pill polling:
        // Before: 250 calls (40 ms) to full EnumDisplayMonitors + GetCursorPos
        let t0 = std::time::Instant::now();
        for _ in 0..250 {
            let _ = is_cursor_in_pill_zone(None, false, 1.0);
        }
        let before = t0.elapsed();

        // After (stationary cursor): 50 calls (200 ms) to GetCursorPos only
        let t1 = std::time::Instant::now();
        for _ in 0..50 {
            let _ = get_cursor_pos();
        }
        let after_stationary = t1.elapsed();

        // After (moving cursor away from top): 83 calls (120 ms) with cached monitor
        let mon = get_target_monitor(None);
        let t2 = std::time::Instant::now();
        for _ in 0..83 {
            if let (Some(pt), Some(m)) = (get_cursor_pos(), mon.as_ref()) {
                let _ = check_pill_zone(m, pt, false, 1.0);
            }
        }
        let after_moving = t2.elapsed();

        println!(
            "10s idle pill polling CPU work: before={:?} (250 wakeups), after_stationary={:?} (50 wakeups), after_moving={:?} (83 wakeups)",
            before, after_stationary, after_moving
        );
    }
}
