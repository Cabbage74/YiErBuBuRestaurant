#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod install;
#[cfg(target_os = "macos")]
mod model;
#[cfg(target_os = "macos")]
mod synthesis;
#[cfg(voice)]
mod voice;

// The only export is a small PNG with an app-generated, non-overwriting name.
#[tauri::command]
fn save_postcard(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), &'static str> {
    use std::{
        fs::OpenOptions,
        io::Write,
        time::{SystemTime, UNIX_EPOCH},
    };
    use tauri::{ipc::InvokeBody, Manager};

    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("需要 PNG 图片");
    };
    if bytes.len() > 8_000_000 || !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("无效的明信片");
    }
    let dir = app.path().download_dir().map_err(|_| "找不到下载目录")?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "无法读取时间")?
        .as_millis();
    let file = dir.join(format!("一二布布餐厅-{stamp}.png"));
    let mut output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(file)
        .map_err(|_| "无法写入下载目录")?;
    output.write_all(bytes).map_err(|_| "保存明信片失败")
}

fn main() {
    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    if install::command(&context.config().identifier) {
        return;
    }
    let app = tauri::Builder::default();
    #[cfg(not(target_os = "macos"))]
    let app = app.invoke_handler(tauri::generate_handler![save_postcard]);
    // Typed chat and synthesis do not require any microphone APIs.
    #[cfg(all(target_os = "macos", not(voice)))]
    let app = app.invoke_handler(tauri::generate_handler![
        save_postcard,
        model::classify,
        model::local_models,
        model::think,
        synthesis::synthesize,
        synthesis::interrupt_speech,
        synthesis::unload_speech
    ]);
    #[cfg(voice)]
    let app = app
        .invoke_handler(tauri::generate_handler![
            save_postcard,
            model::classify,
            model::local_models,
            model::think,
            synthesis::synthesize,
            synthesis::interrupt_speech,
            synthesis::unload_speech,
            voice::voice_available,
            voice::request_microphone,
            voice::listen,
            voice::playback_reference,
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
    app.build(context)
        .expect("无法启动一二布布餐厅")
        .run(|_, _event| {
            #[cfg(target_os = "macos")]
            if matches!(_event, tauri::RunEvent::Exit) {
                model::shutdown();
                synthesis::shutdown();
            }
        });
}
