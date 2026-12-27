use crate::{open_settings, toggle_enabled};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

pub fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let settings_item = MenuItem::with_id(app, "settings", "Open Settings", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let toggle_item =
        MenuItem::with_id(app, "toggle", "Pause / Resume Wallpaper", true, None::<&str>)
            .map_err(|e| e.to_string())?;
    let preview_item =
        MenuItem::with_id(app, "preview", "Toggle Demo Preview", true, None::<&str>)
            .map_err(|e| e.to_string())?;
    let reload_item = MenuItem::with_id(app, "reload", "Reload Lyrics", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sep = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)
        .map_err(|e| e.to_string())?;

    let menu = Menu::with_items(
        app,
        &[
            &settings_item,
            &toggle_item,
            &preview_item,
            &reload_item,
            &sep,
            &quit_item,
        ],
    )
    .map_err(|e| e.to_string())?;

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("Missing default app icon")?;

    TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .tooltip("Ficheye Lyrics Wallpaper")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "settings" => open_settings(app),
            "toggle" => {
                toggle_enabled(app);
            }
            "preview" => {
                let _ = app.emit("toggle-preview", ());
            }
            "reload" => {
                let _ = app.emit("reload-lyrics-request", ());
            }
            "quit" => {
                if let Some(wp) = app.get_webview_window("wallpaper") {
                    let target = app.state::<crate::SharedState>().config.lock().unwrap().target_monitor;
                    crate::wallpaper::detach(&wp, target);
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_settings(tray.app_handle());
            }
        })
        .build(app)
        .map_err(|e| e.to_string())?;

    Ok(())
}
