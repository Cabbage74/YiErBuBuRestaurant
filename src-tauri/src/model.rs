// Private, offline llama.cpp workers. The short kitchen adapter has a separate
// queue, so neither a conversation nor an idle turn can block a stop order.
use serde_json::{json, Value};
use std::{
    fs::{self, DirBuilder},
    io::{self, BufRead, BufReader, Read, Write},
    os::unix::{fs::DirBuilderExt, net::UnixStream},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread::sleep,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{ipc::JavaScriptChannelId, Manager};

const INSTALL: &str = "请先安装餐厅本地模型";
const ERROR: &str = "本地模型暂时不可用，请重新开启语音";
const PROMPT: &str = include_str!("intent.txt");
const GRAMMAR: &str = include_str!("plan.gbnf");
static WORKER: Mutex<Option<Worker>> = Mutex::new(None);
static MIND: Mutex<Option<Worker>> = Mutex::new(None);

struct Worker {
    child: Child,
    socket: PathBuf,
}

impl Drop for Worker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_file(&self.socket);
        if let Some(dir) = self.socket.parent() {
            let _ = fs::remove_dir(dir);
        }
    }
}

impl Worker {
    fn start(dir: &Path, adapter: &Path) -> Result<Self, &'static str> {
        Self::launch(dir, "2B", Some(adapter))
    }

    fn launch(dir: &Path, size: &str, adapter: Option<&Path>) -> Result<Self, &'static str> {
        let bin = dir.join("llama-b13331/llama-server");
        let model = dir.join(format!("Qwen3.5-{size}-Q4_K_M.gguf"));
        if !bin.is_file() || !model.is_file() || adapter.is_some_and(|p| !p.is_file()) {
            return Err(INSTALL);
        }
        // macOS has a 104-byte limit on Unix socket paths.
        let name = if adapter.is_some() { "chef" } else { "mind" };
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| ERROR)?
            .as_micros();
        let private = std::env::temp_dir().join(format!("{name}-{}-{stamp:x}", std::process::id()));
        DirBuilder::new()
            .mode(0o700)
            .create(&private)
            .map_err(|_| ERROR)?;
        let socket = private.join("ai.sock");
        let mut command = Command::new(bin);
        if let Some(weights) = adapter {
            command.arg("--lora").arg(weights);
        }
        let child = command
            .arg("--host")
            .arg(&socket)
            .arg("-m")
            .arg(model)
            .args([
                "--offline",
                "--no-webui",
                "--log-disable",
                "--reasoning",
                "off",
            ])
            .args(["-c", "4096", "-np", "1", "--threads-http", "1"])
            // Bound retained prompts even after a long evening. The current
            // slot remains warm, and no slot inspection endpoint is needed.
            .args(["--cache-ram", "64", "--ctx-checkpoints", "2", "--no-slots"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| {
                let _ = fs::remove_dir(&private);
                ERROR
            })?;
        let mut worker = Self { child, socket };
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(25) {
            if worker.child.try_wait().map_err(|_| ERROR)?.is_some() {
                return Err(ERROR);
            }
            if worker.request("/health", "").is_ok() {
                return Ok(worker);
            }
            sleep(Duration::from_millis(80));
        }
        Err(ERROR)
    }

    fn send(&self, path: &str, body: &str) -> io::Result<UnixStream> {
        let mut stream = UnixStream::connect(&self.socket)?;
        stream.set_read_timeout(Some(Duration::from_secs(6)))?;
        stream.set_write_timeout(Some(Duration::from_secs(2)))?;
        let method = if body.is_empty() { "GET" } else { "POST" };
        write!(stream, "{method} {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())?;
        Ok(stream)
    }

    fn request(&self, path: &str, body: &str) -> io::Result<Value> {
        let stream = self.send(path, body)?;
        let mut response = String::new();
        stream.take(65536).read_to_string(&mut response)?;
        let (header, data) = response
            .split_once("\r\n\r\n")
            .ok_or(io::ErrorKind::InvalidData)?;
        if !header.starts_with("HTTP/1.1 200 ") {
            return Err(io::ErrorKind::NotConnected.into());
        }
        Ok(serde_json::from_str(data)?)
    }

    fn classify(&self, input: &str) -> Result<String, &'static str> {
        let body = json!({
            "messages":[
                {"role":"system","content":PROMPT.trim()},
                {"role":"user","content":input}
            ],
            "temperature":0,"max_tokens":56,"cache_prompt":true,
            "grammar":GRAMMAR,
            "chat_template_kwargs":{"enable_thinking":false}
        });
        let result = self
            .request("/v1/chat/completions", &body.to_string())
            .map_err(|_| ERROR)?;
        let choice = &result["choices"][0];
        if choice["finish_reason"] != "stop" {
            return Err("没听完整，请分开说");
        }
        choice["message"]["content"]
            .as_str()
            .filter(|s| !s.is_empty() && s.len() <= 300)
            .map(str::to_owned)
            .ok_or(ERROR)
    }

    // Choice grammars are generated here, never supplied as executable syntax
    // by the web view. Dialogue is plain text and is never parsed as a command.
    fn think(
        &self,
        system: &str,
        input: &str,
        choices: &[String],
        history: &[[String; 2]],
        preview: Option<&dyn Fn(&str)>,
    ) -> Result<String, &'static str> {
        let mut messages = vec![json!({"role":"system","content":system})];
        for [role, content] in history {
            messages.push(json!({"role":role,"content":content}));
        }
        messages.push(json!({"role":"user","content":input}));
        let mut body = json!({
            "messages":messages,
            "temperature": if choices.is_empty() { 0.55 } else { 0.0 },
            "top_p":0.88,"max_tokens":if choices.is_empty() { 112 } else { 40 },
            "repeat_penalty":1.06, "cache_prompt":true,
            "chat_template_kwargs":{"enable_thinking":false}
        });
        if let Some(emit) = preview.filter(|_| choices.is_empty()) {
            body["stream"] = json!(true);
            let stream = self
                .send("/v1/chat/completions", &body.to_string())
                .map_err(|_| ERROR)?;
            return stream_reply(stream, emit).map_err(|_| ERROR);
        }
        if !choices.is_empty() {
            let values = choices
                .iter()
                .map(|s| json!(s).to_string())
                .collect::<Vec<_>>();
            body["grammar"] = json!(format!("root ::= {}", values.join(" | ")));
        }
        let response = self
            .request("/v1/chat/completions", &body.to_string())
            .map_err(|_| ERROR)?;
        let answer = response["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or("")
            .trim();
        if answer.is_empty() || (!choices.is_empty() && !choices.iter().any(|s| s == answer)) {
            return Err("小熊还没想好");
        }
        Ok(answer.to_owned())
    }
}

// The pinned local server returns SSE over HTTP chunks. A transport chunk
// can cut through a JSON line, even through one Chinese character. Only
// forward the first full sentence. A pause at a comma is part of its delivery.
fn stream_reply(stream: impl Read, emit: &dyn Fn(&str)) -> io::Result<String> {
    let mut source = BufReader::new(stream.take(512 * 1024));
    let bad = io::ErrorKind::InvalidData;
    let mut line = String::new();
    source.read_line(&mut line)?;
    if !line.starts_with("HTTP/1.1 200 ") {
        return Err(bad.into());
    }
    let mut chunked = false;
    loop {
        line.clear();
        if source.read_line(&mut line)? == 0 {
            return Err(bad.into());
        }
        if line.trim().is_empty() {
            break;
        }
        chunked |= line
            .trim()
            .eq_ignore_ascii_case("transfer-encoding: chunked");
    }
    let mut buffer = Vec::new();
    let mut answer = String::new();
    let mut sent = false;
    loop {
        if chunked {
            line.clear();
            source.read_line(&mut line)?;
            let length = usize::from_str_radix(line.trim(), 16).map_err(|_| bad)?;
            if length == 0 || length > 65536 {
                return Err(bad.into());
            }
            let start = buffer.len();
            buffer.resize(start + length, 0);
            source.read_exact(&mut buffer[start..])?;
            let mut end = [0u8; 2];
            source.read_exact(&mut end)?;
            if end != *b"\r\n" {
                return Err(bad.into());
            }
        } else if source.read_until(b'\n', &mut buffer)? == 0 {
            return Err(bad.into());
        }
        while let Some(n) = buffer.iter().position(|b| *b == b'\n') {
            let event: Vec<_> = buffer.drain(..=n).collect();
            let Some(data) = event.strip_prefix(b"data:") else {
                continue;
            };
            let data = std::str::from_utf8(data).map_err(|_| bad)?.trim();
            if data == "[DONE]" {
                if answer.trim().is_empty() {
                    return Err(bad.into());
                }
                return Ok(answer.trim().to_owned());
            }
            let delta: Value = serde_json::from_str(data)?;
            if let Some(text) = delta["choices"][0]["delta"]["content"].as_str() {
                answer.push_str(text);
                if !sent {
                    if let Some((at, ch)) =
                        answer.char_indices().enumerate().find_map(|(i, (at, ch))| {
                            (i >= 8 && "。！？".contains(ch)).then_some((at, ch))
                        })
                    {
                        let end = at + ch.len_utf8();
                        if answer[end..].trim().chars().count() >= 2 {
                            emit(answer[..end].trim());
                            sent = true;
                        }
                    }
                }
            }
        }
    }
}

pub fn shutdown() {
    *WORKER.lock().unwrap() = None;
    *MIND.lock().unwrap() = None;
}

pub(crate) fn size(dir: &Path) -> &'static str {
    if let Some(profile) = crate::install::profile(dir) {
        return match profile["model"].as_str() {
            Some("4B") if dir.join("Qwen3.5-4B-Q4_K_M.gguf").is_file() => "4B",
            Some("2B") if dir.join("Qwen3.5-2B-Q4_K_M.gguf").is_file() => "2B",
            _ => "",
        };
    }
    if fs::read_to_string(dir.join("agent-size.txt")).is_ok_and(|v| v.trim() == "2B")
        && dir.join("Qwen3.5-2B-Q4_K_M.gguf").is_file()
    {
        return "2B";
    }
    if dir.join("Qwen3.5-4B-Q4_K_M.gguf").is_file() {
        "4B"
    } else if dir.join("Qwen3.5-2B-Q4_K_M.gguf").is_file() {
        "2B"
    } else {
        ""
    }
}

// Use the release worker, bundled adapter and real grammar. Run the two
// workers sequentially so that checking an install also works on small Macs.
pub(crate) fn check(dir: &Path, resources: &Path, size: &str) -> Result<(), &'static str> {
    let input = "菜单番茄蘑菇|我空|上空|下空|一二闲|布布闲|刚才无\n玩家：布布你去干活";
    let plan = Worker::start(dir, &resources.join("kitchen.gguf"))?.classify(input)?;
    if plan != "布布自主" {
        return Err("2B 餐厅指令和补丁未通过分工验证");
    }
    let partner = Worker::launch(dir, size, None)?;
    partner.think("你是餐厅的小熊，用一句中文回答。", "你好呀", &[], &[], None)?;
    let actions = ["切番茄".to_string(), "切蘑菇".to_string()];
    partner.think(
        "选一项工作。",
        "厨房有一碗番茄汤订单。",
        &actions,
        &[],
        None,
    )?;
    Ok(())
}

#[tauri::command]
pub fn local_models(app: tauri::AppHandle) -> Result<Value, &'static str> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| INSTALL)?
        .join("voice");
    let llm = if dir.join("llama-b13331/llama-server").is_file() {
        size(&dir)
    } else {
        ""
    };
    let auto = crate::synthesis::enabled_by_default(&dir);
    Ok(json!({"llm":llm, "speech":crate::synthesis::available(&app, &dir),"speechDefault":auto}))
}

#[tauri::command]
pub async fn think(
    app: tauri::AppHandle,
    system: String,
    input: String,
    choices: Vec<String>,
    background: bool,
    history: Option<Vec<[String; 2]>>,
    webview: tauri::Webview,
    preview: Option<JavaScriptChannelId>,
) -> Result<String, &'static str> {
    let preview = preview.map(|id| id.channel_on::<_, String>(webview));
    let history = history.unwrap_or_default();
    if system.len() > 2400
        || input.len() > 6400
        || choices.len() > 16
        || history.len() > 6
        || history.iter().any(|[role, text]| {
            !matches!(role.as_str(), "user" | "assistant")
                || text.len() > 560
                || text.contains("<|")
        })
        || choices
            .iter()
            .any(|s| s.is_empty() || s.len() > 80 || s.contains(['\r', '\n']))
        || input.contains("<|")
        || system.contains("<|")
    {
        return Err("这句话有点长，请分开说");
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| INSTALL)?
        .join("voice");
    tauri::async_runtime::spawn_blocking(move || {
        // Never accumulate a backlog of speculative turns.
        let mut slot = if background {
            MIND.try_lock().map_err(|_| "正在接话")?
        } else {
            MIND.lock().map_err(|_| ERROR)?
        };
        let model = size(&dir);
        if model.is_empty() {
            return Err(INSTALL);
        }
        if slot.is_none() {
            *slot = Some(Worker::launch(&dir, model, None)?);
        }
        if input.is_empty() {
            return Ok(model.to_string());
        }
        let emit = |prefix: &str| {
            if let Some(channel) = &preview {
                let _ = channel.send(prefix.to_owned());
            }
        };
        let answer = slot.as_ref().unwrap().think(
            &system,
            &input,
            &choices,
            &history,
            preview.as_ref().map(|_| &emit as &dyn Fn(&str)),
        );
        if answer == Err(ERROR) {
            *slot = None;
        }
        answer
    })
    .await
    .map_err(|_| ERROR)?
}

#[tauri::command]
pub async fn classify(app: tauri::AppHandle, input: String) -> Result<String, &'static str> {
    if input.len() > 1500 || input.contains("<|") {
        return Err("这句话有点长，请分开说");
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| INSTALL)?
        .join("voice");
    if size(&dir).is_empty() {
        return Err(INSTALL);
    }
    let adapter = app
        .path()
        .resource_dir()
        .map_err(|_| INSTALL)?
        .join("assets/kitchen.gguf");
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = WORKER.lock().unwrap();
        if slot.is_none() {
            *slot = Some(Worker::start(&dir, &adapter)?);
        }
        let result = slot.as_ref().unwrap().classify(&input);
        if result == Err(ERROR) {
            *slot = None;
        }
        result
    })
    .await
    .map_err(|_| ERROR)?
}

#[cfg(test)]
#[path = "../../tests/voice-model.rs"]
mod tests;
