use std::{
    ffi::{c_char, CStr},
    sync::Mutex,
};
use tauri::{async_runtime, ipc::Channel};

type Events = Channel<(String, String)>;
// There is one kitchen window. Ignore callbacks from a previous listening session.
static LISTENER: Mutex<(u32, Option<Events>)> = Mutex::new((0, None));
static PERMISSIONS: Mutex<Vec<async_runtime::Sender<bool>>> = Mutex::new(Vec::new());

extern "C" {
    fn kitchen_voice_available() -> bool;
    fn kitchen_request_microphone(reply: extern "C" fn(bool));
    fn kitchen_voice(id: u32, callback: Option<extern "C" fn(u32, *const c_char, *const c_char)>);
}

extern "C" fn permission_result(granted: bool) {
    for request in PERMISSIONS.lock().unwrap().drain(..) {
        let _ = request.try_send(granted);
    }
}

#[tauri::command]
pub async fn request_microphone() -> bool {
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
        let copy = |ptr| unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned();
        let _ = channel.send((copy(kind), copy(text)));
    }
}

#[tauri::command]
pub fn voice_available() -> bool {
    // Only checks the running macOS version. Does not open a microphone.
    unsafe { kitchen_voice_available() }
}

#[tauri::command]
pub fn listen(window: tauri::Window, events: Events) -> Result<(), &'static str> {
    if !window.is_focused().unwrap_or(false) {
        return Err("请回到餐厅后再开麦");
    }
    set_listener(Some(events));
    Ok(())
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
    listener.1 = events;
    let callback = listener.1.as_ref().map(|_| receive as extern "C" fn(_, _, _));
    // The Swift entry point enqueues work on the main queue and never calls back inline.
    unsafe { kitchen_voice(listener.0, callback) }
}
