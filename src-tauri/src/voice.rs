use std::{
    ffi::{c_char, CStr},
    sync::Mutex,
};
use tauri::{async_runtime, ipc::Channel, Manager};

type Events = Channel<(String, String)>;
// There is one kitchen window. Ignore callbacks from a previous listening session.
static LISTENER: Mutex<(u32, Option<Events>)> = Mutex::new((0, None));
static PERMISSIONS: Mutex<Vec<async_runtime::Sender<bool>>> = Mutex::new(Vec::new());

extern "C" {
    fn kitchen_voice_available(local: bool) -> bool;
    fn kitchen_ask_once();
    fn kitchen_request_microphone(reply: extern "C" fn(bool));
    fn kitchen_voice(id: u32, callback: Option<extern "C" fn(u32, *const c_char, *const c_char)>);
    fn kitchen_playback(token: u32, samples: *const u8, size: usize);
}

extern "C" fn permission_result(granted: bool) {
    for request in PERMISSIONS.lock().unwrap().drain(..) {
        let _ = request.try_send(granted);
    }
}

#[tauri::command]
pub async fn request_microphone(app: tauri::AppHandle) -> bool {
    if !voice_available(app) {
        return false;
    }
    let (tx, mut rx) = async_runtime::channel(1);
    {
        let mut pending = PERMISSIONS.lock().unwrap();
        pending.push(tx);
        if pending.len() == 1 {
            // The callback is always delivered asynchronously on macOS.
            unsafe { kitchen_request_microphone(permission_result) }
        }
    }
    rx.recv().await.unwrap_or(false)
}

extern "C" fn receive(id: u32, kind: *const c_char, text: *const c_char) {
    let channel = {
        let listener = LISTENER.lock().unwrap();
        if listener.0 != id {
            return;
        }
        listener.1.clone()
    };
    if let Some(channel) = channel {
        // Swift passes two non-null UTF-8 strings valid until this callback returns.
        let copy = |ptr| {
            unsafe { CStr::from_ptr(ptr) }
                .to_string_lossy()
                .into_owned()
        };
        let _ = channel.send((copy(kind), copy(text)));
    }
}

pub(crate) fn supported(dir: &std::path::Path) -> bool {
    let local = dir.join("mandarin/recognize").is_file();
    crate::install::enabled(dir, "asr") && unsafe { kitchen_voice_available(local) }
}

pub(crate) fn ask_once() {
    // Only the native app's explicit --ask-microphone launch reaches here.
    unsafe { kitchen_ask_once() }
}

#[tauri::command]
pub fn voice_available(app: tauri::AppHandle) -> bool {
    app.path()
        .app_data_dir()
        .is_ok_and(|path| supported(&path.join("voice")))
}

#[tauri::command]
pub fn listen(window: tauri::Window, events: Events) -> Result<(), &'static str> {
    if !voice_available(window.app_handle().clone()) {
        return Err("voice_disabled");
    }
    if !window.is_focused().unwrap_or(false) {
        // WebKit can regain DOM focus before the native window does.
        // The page may retry this request, but never start capture here.
        return Err("window_unfocused");
    }
    set_listener(Some(events));
    Ok(())
}

#[tauri::command]
pub fn playback_reference(request: tauri::ipc::Request<'_>) {
    // One request number, followed by up to 300 ms of mono float32 game audio.
    if let tauri::ipc::InvokeBody::Raw(bytes) = request.body() {
        if (4..=19204).contains(&bytes.len()) && bytes.len() % 4 == 0 {
            let token = u32::from_le_bytes(bytes[..4].try_into().unwrap());
            let samples = &bytes[4..];
            unsafe { kitchen_playback(token, samples.as_ptr(), samples.len()) }
        }
    }
}

#[tauri::command]
pub fn stop_listening() {
    set_listener(None);
}

fn set_listener(events: Option<Events>) {
    let mut listener = LISTENER.lock().unwrap();
    if events.is_none() && listener.1.is_none() {
        return;
    }
    listener.0 = listener.0.wrapping_add(1);
    let old = std::mem::replace(&mut listener.1, events);
    let callback = listener
        .1
        .as_ref()
        .map(|_| receive as extern "C" fn(_, _, _));
    // The Swift entry point enqueues work on the main queue and never calls back inline.
    unsafe { kitchen_voice(listener.0, callback) }
    drop(listener);
    // macOS can deactivate the window without delivering a WebView blur.
    // Clear that session's indicator even if the page missed the event.
    if let Some(channel) = old {
        let _ = channel.send(("closed".into(), String::new()));
    }
}
