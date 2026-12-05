pub mod audio;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use audio::devices::{self, DeviceInfo};
use audio::engine::{Engine, SplitConfig, SplitStarted};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

const AUTOSTART_ARG: &str = "--autostart";

const AUTOSTART_NAME: &str = "AudioMaz";

struct CloseToTray(AtomicBool);

fn show_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn quit(app: &AppHandle) {
    app.state::<Engine>().stop_all();
    app.exit(0);
}

#[tauri::command]
async fn list_audio_devices() -> Result<Vec<DeviceInfo>, String> {
    devices::list()
}

#[tauri::command]
async fn list_audio_programs() -> Result<Vec<audio::programs::ProgramInfo>, String> {
    audio::programs::list()
}

#[tauri::command]
async fn start_split(engine: State<'_, Engine>, split: SplitConfig) -> Result<SplitStarted, String> {
    engine.start(split)
}

#[tauri::command]
async fn stop_split(engine: State<'_, Engine>, id: String) -> Result<(), String> {
    engine.stop(&id);
    Ok(())
}

#[tauri::command]
fn set_output(
    engine: State<'_, Engine>,
    split_id: String,
    key: String,
    volume: f32,
    muted: bool,
    delay_ms: u32,
) -> Result<(), String> {
    engine.set_output(&split_id, &key, volume, muted, delay_ms)
}

#[tauri::command]
fn set_latency(engine: State<'_, Engine>, ms: u32) {
    engine.set_latency(ms);
}

#[tauri::command]
fn set_close_to_tray(state: State<'_, CloseToTray>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn open_sound_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("control")
            .arg("mmsys.cpl,,0")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Couldn't open Sound settings: {e}"))
    }
    #[cfg(not(windows))]
    {
        Err("Sound settings are only available on Windows.".into())
    }
}

#[tauri::command]
fn open_volume_mixer() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:apps-volume")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Couldn't open the volume mixer: {e}"))
    }
    #[cfg(not(windows))]
    {
        Err("The volume mixer is only available on Windows.".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main_window(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name(AUTOSTART_NAME)
                .args([AUTOSTART_ARG])
                .build(),
        )
        .manage(Engine::default())
        .manage(CloseToTray(AtomicBool::new(true)))
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Open AudioMaz", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit_item])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("AudioMaz")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "quit" => quit(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if !std::env::args().any(|a| a == AUTOSTART_ARG) {
                show_main_window(app.handle());
            }

            let handle = app.handle().clone();
            std::thread::Builder::new().name("levels".into()).spawn(move || loop {
                std::thread::sleep(Duration::from_millis(33));
                let levels = handle.state::<Engine>().levels();
                if !levels.is_empty() {
                    let _ = handle.emit("levels", levels);
                }
            })?;
            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                if window.state::<CloseToTray>().0.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            tauri::WindowEvent::Destroyed => window.state::<Engine>().stop_all(),
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            list_audio_devices,
            list_audio_programs,
            start_split,
            stop_split,
            set_output,
            set_latency,
            set_close_to_tray,
            open_sound_settings,
            open_volume_mixer
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
