//! Headless verification of the installed .app. No webview, game storage,
//! microphone access or playback. Asking for consent is a separate launch.
use crate::{model, synthesis};
use serde_json::{json, Value};
use std::{env, fs, io::ErrorKind, path::Path};

// No receipt means an older, file-discovered install. A damaged receipt
// must never opt a player back into disabled features.
pub(crate) fn profile(dir: &Path) -> Option<Value> {
    match fs::read(dir.join("install.json")) {
        Ok(bytes) => Some(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(e) if e.kind() == ErrorKind::NotFound => None,
        Err(_) => Some(Value::Null),
    }
}

pub(crate) fn enabled(dir: &Path, feature: &str) -> bool {
    profile(dir).is_none_or(|p| p[feature] == true)
}

fn microphone(dir: &Path) -> bool {
    #[cfg(voice)]
    return crate::voice::supported(dir);
    #[cfg(not(voice))]
    {
        let _ = dir;
        false
    }
}

fn check(dir: &Path) -> Result<Value, &'static str> {
    let executable = env::current_exe().map_err(|_| "无法定位餐厅")?;
    let resources = executable
        .parent()
        .and_then(Path::parent)
        .ok_or("请从打包好的餐厅执行验收")?
        .join("Resources/assets");
    let size = model::size(dir);
    let speech = synthesis::available_at(dir, &resources);
    if !size.is_empty() {
        eprintln!("正在验证 2B 厨房指令、{size} 对话和选工");
        model::check(dir, &resources, size)?;
    }
    if speech {
        eprintln!("正在验证两只熊的动态配音，不外放");
        synthesis::check(dir, &resources)?;
    }
    Ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "model": if size.is_empty() { "off" } else { size },
        "asr": microphone(dir), "tts": speech,
    }))
}

pub(crate) fn command(identifier: &str) -> bool {
    let Some(arg) = env::args().nth(1) else {
        return false;
    };
    if arg != "--check-install" && arg != "--ask-microphone" {
        return false;
    }
    let Some(home) = env::var_os("HOME") else {
        std::process::exit(1)
    };
    let dir = Path::new(&home)
        .join("Library/Application Support")
        .join(identifier)
        .join("voice");
    if arg == "--ask-microphone" {
        #[cfg(voice)]
        if microphone(&dir) {
            crate::voice::ask_once();
            return true;
        }
        println!("unavailable");
        return true;
    }
    match check(&dir) {
        Ok(result) => println!("{result}"),
        Err(message) => {
            eprintln!("验收失败，{message}");
            std::process::exit(1)
        }
    }
    true
}
