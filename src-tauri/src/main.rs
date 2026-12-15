#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(voice)]
mod voice;
#[cfg(voice)]
mod model;

fn main() {
    let app = tauri::Builder::default();
    #[cfg(voice)]
    let app = app
        .invoke_handler(tauri::generate_handler![
            model::classify,
            voice::voice_available,
            voice::listen,
            voice::stop_listening
        ])
        .on_window_event(|_, event| {
            if matches!(
                event,
                tauri::WindowEvent::Focused(false) | tauri::WindowEvent::Destroyed
            ) {
                voice::stop_listening();
            }
        });
    app.build(tauri::generate_context!())
        .expect("无法启动一二布布餐厅")
        .run(|_, _event| {
            #[cfg(voice)]
            if matches!(_event, tauri::RunEvent::Exit) {
                model::shutdown();
            }
        });
}
