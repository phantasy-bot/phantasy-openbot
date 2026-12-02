/*!
Floating transparent desktop companion window (Animates.ai-style overlay outside the main window).

Spawns a borderless, shadowless, transparent, always-on-top `WebviewWindow` labeled `"companion"`
loaded on the same owned origin as `"main"` with `?companion=overlay`, so authentication,
conversations, preferences, and VRM/PNGTuber presence stay synchronized without duplicating state.
*/

use std::sync::{atomic::AtomicBool, Mutex};
use tauri::{Emitter, Manager};

use super::Shell;

pub const PLUGIN: &str = "phantasy-companion";
pub const COMPANION_WINDOW: &str = "companion";

pub const PERMISSIONS: [&str; 3] = [
    "phantasy-companion:allow-open-companion",
    "phantasy-companion:allow-close-companion",
    "phantasy-companion:allow-companion-open",
];

#[derive(Default)]
pub struct Bridge {
    enabled: AtomicBool,
    granted: Mutex<Vec<String>>,
}

/// Enable granting `phantasy-companion` capabilities once `generate_context!` compiled them.
pub fn enable<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    app.state::<Shell>()
        .companion_bridge
        .enabled
        .store(true, std::sync::atomic::Ordering::SeqCst);
}

fn loop_or_owned_origin(address: &str) -> Option<String> {
    let url = tauri::Url::parse(address).ok()?;
    let host = url.host_str()?;
    let stripped = host.trim_start_matches('[').trim_end_matches(']');
    let is_loopback = stripped == "localhost"
        || stripped
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback());
    if (url.scheme() == "http" && is_loopback && url.port().is_some()) || url.scheme() == "https" {
        Some(url.origin().ascii_serialization())
    } else {
        None
    }
}

/// Grant `"main"` and `"companion"` windows permission to manage & drag the floating companion.
pub fn allow<R: tauri::Runtime>(app: &tauri::AppHandle<R>, address: &str) {
    let Some(origin) = loop_or_owned_origin(address) else {
        return;
    };
    let shell = app.state::<Shell>();
    if !shell
        .companion_bridge
        .enabled
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        return;
    }
    let mut granted = shell.companion_bridge.granted.lock().unwrap();
    if granted.contains(&origin) {
        return;
    }

    let mut capability =
        tauri::ipc::CapabilityBuilder::new(format!("phantasy-companion-{}", granted.len()))
            .remote(format!("{origin}/*"))
            .local(false)
            .window("main")
            .window(COMPANION_WINDOW)
            .permission("core:window:allow-start-dragging")
            .permission("core:window:allow-close")
            .permission("core:window:allow-set-always-on-top")
            .permission("core:event:default");
    for perm in PERMISSIONS {
        capability = capability.permission(perm);
    }

    match app.add_capability(capability) {
        Ok(()) => granted.push(origin),
        Err(error) => log::warn!("[companion] could not allow companion capability: {error}"),
    }
}

fn companion_target_url(current: &tauri::Url, path: Option<String>) -> Result<tauri::Url, String> {
    let mut target = current.clone();
    if let Some(custom_path) = path {
        let trimmed = custom_path.trim();
        if !trimmed.is_empty() {
            if let Ok(joined) = current.join(trimmed) {
                if joined.origin() == current.origin() {
                    target = joined;
                }
            }
        }
    }
    target.set_query(Some("companion=overlay"));
    Ok(target)
}

#[tauri::command]
async fn open_companion<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::WebviewWindow<R>,
    path: Option<String>,
) -> Result<bool, String> {
    let current_url = window.url().map_err(|e| e.to_string())?;
    let target_url = companion_target_url(&current_url, path)?;
    allow(&app, target_url.as_str());

    if let Some(existing) = app.get_webview_window(COMPANION_WINDOW) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_always_on_top(true);
        let _ = existing.set_focus();
        let _ = app.emit_to("main", "companion-window-changed", true);
        return Ok(true);
    }

    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        COMPANION_WINDOW,
        tauri::WebviewUrl::External(target_url),
    )
    .title("Phantasy Companion")
    .inner_size(340.0, 520.0)
    .min_inner_size(220.0, 320.0)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(true)
    .background_color(tauri::window::Color(0, 0, 0, 0));

    if let Ok(Some(monitor)) = window
        .current_monitor()
        .or_else(|_| app.primary_monitor())
    {
        let scale = monitor.scale_factor().max(1.0);
        let size = monitor.size();
        let pos = monitor.position();
        let width_logical = (size.width as f64) / scale;
        let height_logical = (size.height as f64) / scale;
        let origin_x = (pos.x as f64) / scale;
        let origin_y = (pos.y as f64) / scale;
        let x = (origin_x + width_logical - 372.0).max(origin_x + 24.0);
        let y = (origin_y + height_logical - 560.0).max(origin_y + 40.0);
        builder = builder.position(x, y);
    }

    let companion_win = builder.build().map_err(|e| e.to_string())?;
    let app_handle = app.clone();
    companion_win.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let _ = app_handle.emit_to("main", "companion-window-changed", false);
        }
    });

    let _ = app.emit_to("main", "companion-window-changed", true);
    Ok(true)
}

#[tauri::command]
async fn close_companion<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window(COMPANION_WINDOW) {
        let _ = existing.close();
    }
    let _ = app.emit_to("main", "companion-window-changed", false);
    Ok(false)
}

#[tauri::command]
async fn companion_open<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> bool {
    app.get_webview_window(COMPANION_WINDOW).is_some()
}

pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new(PLUGIN)
        .invoke_handler(tauri::generate_handler![
            open_companion,
            close_companion,
            companion_open
        ])
        .build()
}
