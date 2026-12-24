// One private Qwen3-TTS process for the two voices. No web server, speech files
// or user text on the command line. Buffers cross Tauri as binary, not JSON.
use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicUsize, Ordering},
        mpsc::{self, Receiver},
        Mutex,
    },
    time::Duration,
};
use tauri::{ipc::Channel, Manager};

const ERROR: &str = "小熊暂时用字幕回答";
const SCRIPT: &str = include_str!("synthesize.py");
const PACK: &str = "qwen3-tts";
const MAX_BYTES: usize = 24_000 * 2 * 60;
static SYNTH: Mutex<Option<Synth>> = Mutex::new(None);
static TURN: AtomicUsize = AtomicUsize::new(0);

struct Synth {
    child: Child,
    input: ChildStdin,
    blocks: Receiver<Vec<u8>>,
}

// The game owns both cast.flac and its voice references. Replacing the app
// must not leave an older install's speaker identity behind.
fn references(app: &tauri::AppHandle) -> Result<PathBuf, &'static str> {
    let path = app
        .path()
        .resource_dir()
        .map_err(|_| ERROR)?
        .join("assets/voices.npz");
    path.is_file().then_some(path).ok_or(ERROR)
}

fn installed(dir: &Path) -> bool {
    if !crate::install::enabled(dir, "tts") {
        return false;
    }
    let root = dir.join(PACK);
    [
        "env/bin/python",
        "model/model.safetensors",
        "model/speech_tokenizer/model.safetensors",
    ]
    .iter()
    .all(|path| root.join(path).is_file())
}

pub(crate) fn available_at(dir: &Path, assets: &Path) -> bool {
    installed(dir) && assets.join("voices.npz").is_file()
}

pub fn available(app: &tauri::AppHandle, dir: &Path) -> bool {
    app.path()
        .resource_dir()
        .is_ok_and(|path| available_at(dir, &path.join("assets")))
}

pub fn enabled_by_default(dir: &Path) -> bool {
    if let Some(profile) = crate::install::profile(dir) {
        return profile["speechDefault"].as_bool().unwrap_or(false);
    }
    !std::fs::read_to_string(dir.join(PACK).join("speech-default.txt"))
        .is_ok_and(|v| v.trim() == "off")
}

pub(crate) fn check(dir: &Path, resources: &Path) -> Result<(), &'static str> {
    let mut voice = Synth::start(dir, &resources.join("voices.npz"))?;
    for (actor, words) in [("yier", "我来做南瓜汤！"), ("bubu", "看我切菜！")] {
        let mut audible = 0;
        let ok = voice.run(actor, words, TURN.load(Ordering::Acquire), |block| {
            audible += block
                .chunks_exact(2)
                .filter(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs() > 120)
                .count();
            true
        })?;
        if !ok || audible < 1200 {
            return Err("小熊配音没有生成有效声音");
        }
    }
    Ok(())
}

impl Drop for Synth {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Synth {
    fn start(dir: &Path, voices: &Path) -> Result<Self, &'static str> {
        if !installed(dir) {
            return Err(ERROR);
        }
        let root = dir.join(PACK);
        let mut child = Command::new(root.join("env/bin/python"))
            .current_dir(&root)
            .args(["-I", "-u", "-B", "-c", SCRIPT])
            .arg(voices)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| ERROR)?;
        let input = child.stdin.take().ok_or(ERROR)?;
        let mut output = child.stdout.take().ok_or(ERROR)?;
        let (tx, blocks) = mpsc::sync_channel(2);
        std::thread::spawn(move || {
            let mut header = [0; 4];
            while output.read_exact(&mut header).is_ok() {
                let len = u32::from_le_bytes(header) as usize;
                if len > 24_000 * 2 * 2 || len % 2 != 0 {
                    break;
                }
                let mut pcm = vec![0; len];
                if output.read_exact(&mut pcm).is_err() || tx.send(pcm).is_err() {
                    break;
                }
            }
        });
        let synth = Self {
            child,
            input,
            blocks,
        };
        if !synth.block(90)?.is_empty() {
            return Err(ERROR);
        }
        Ok(synth)
    }

    fn block(&self, seconds: u64) -> Result<Vec<u8>, &'static str> {
        self.blocks
            .recv_timeout(Duration::from_secs(seconds))
            .map_err(|_| ERROR)
    }

    fn run(
        &mut self,
        id: &str,
        text: &str,
        turn: usize,
        mut emit: impl FnMut(Vec<u8>) -> bool,
    ) -> Result<bool, &'static str> {
        writeln!(self.input, "{}", serde_json::json!([id, text])).map_err(|_| ERROR)?;
        let mut count = 0;
        loop {
            let block = self.block(16)?;
            if block.is_empty() {
                return Ok(count > 0);
            }
            count += block.len();
            let keep = turn == TURN.load(Ordering::Acquire) && count <= MAX_BYTES && emit(block);
            self.input
                .write_all(if keep { b"+" } else { b"-" })
                .map_err(|_| ERROR)?;
            if !keep {
                if !self.block(5)?.is_empty() {
                    return Err(ERROR);
                }
                return Ok(false);
            }
        }
    }
}

#[tauri::command]
pub fn interrupt_speech() {
    TURN.fetch_add(1, Ordering::AcqRel);
}

#[tauri::command]
pub async fn unload_speech() -> Result<(), &'static str> {
    interrupt_speech();
    tauri::async_runtime::spawn_blocking(|| {
        *SYNTH.lock().map_err(|_| ERROR)? = None;
        Ok(())
    })
    .await
    .map_err(|_| ERROR)?
}

#[tauri::command]
pub async fn synthesize(
    app: tauri::AppHandle,
    id: String,
    text: String,
    audio: Channel,
) -> Result<bool, &'static str> {
    if !matches!(id.as_str(), "yier" | "bubu") || text.chars().count() > 160 {
        return Err(ERROR);
    }
    let dir = app.path().app_data_dir().map_err(|_| ERROR)?.join("voice");
    let turn = TURN.load(Ordering::Acquire);
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = SYNTH.lock().map_err(|_| ERROR)?;
        if turn != TURN.load(Ordering::Acquire) {
            return Ok(false);
        }
        if slot.is_none() {
            *slot = Some(Synth::start(&dir, &references(&app)?)?);
        }
        if text.is_empty() {
            return Ok(true);
        }
        if turn != TURN.load(Ordering::Acquire) {
            return Ok(false);
        }
        let result = slot
            .as_mut()
            .unwrap()
            .run(&id, &text, turn, |pcm| audio.send(pcm.into()).is_ok());
        if result.is_err() {
            *slot = None;
        }
        if result == Ok(true) {
            let _ = audio.send(Vec::new().into());
        }
        result
    })
    .await
    .map_err(|_| ERROR)?
}

pub fn shutdown() {
    interrupt_speech();
    // If a block is in flight, closing the parent's pipe on exit also stops it.
    if let Ok(mut slot) = SYNTH.try_lock() {
        *slot = None;
    }
}

#[cfg(test)]
#[path = "../../tests/voice-synthesis.rs"]
mod tests;
