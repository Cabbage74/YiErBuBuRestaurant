// Run one private, offline llama.cpp worker for this game. No TCP port,
// and no speech or prompt data in process arguments or log files.
use serde_json::{json, Value};
use std::{
    fs::{self, DirBuilder},
    io::{self, Read, Write},
    os::unix::{fs::DirBuilderExt, net::UnixStream},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread::sleep,
    time::{Duration, Instant},
};
use tauri::Manager;

const INSTALL: &str = "请先安装餐厅本地模型";
const ERROR: &str = "本地模型暂时不可用，请重新开启语音";
const PROMPT: &str = include_str!("intent.txt");
static WORKER: Mutex<Option<Worker>> = Mutex::new(None);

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
    fn start(dir: &Path) -> Result<Self, &'static str> {
        let bin = dir.join("llama-b13331/llama-server");
        let model = dir.join("Qwen3.5-2B-Q4_K_M.gguf");
        if !bin.is_file() || !model.is_file() {
            return Err(INSTALL);
        }
        // macOS has a 104-byte limit on Unix socket paths.
        let private = std::env::temp_dir().join(format!("chef-{}", std::process::id()));
        DirBuilder::new()
            .mode(0o700)
            .create(&private)
            .map_err(|_| ERROR)?;
        let socket = private.join("ai.sock");
        let child = Command::new(bin)
            .arg("--host")
            .arg(&socket)
            .arg("-m")
            .arg(model)
            .args(["--offline", "--no-webui", "--log-disable", "--reasoning", "off"])
            .args(["-c", "2048", "-np", "1", "--threads-http", "1"])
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

    fn request(&self, path: &str, body: &str) -> io::Result<Value> {
        let mut stream = UnixStream::connect(&self.socket)?;
        stream.set_read_timeout(Some(Duration::from_secs(6)))?;
        stream.set_write_timeout(Some(Duration::from_secs(2)))?;
        let method = if body.is_empty() { "GET" } else { "POST" };
        write!(stream, "{method} {path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())?;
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
        let mut messages = vec![json!({"role":"system","content":PROMPT})];
        for (example, intent) in [
            ("帮我弄点西红柿", "A"),
            ("这碗你来端吧", "B"),
            ("这锅我自己来", "C"),
            ("汤送了吗", "D"),
            ("一二别切番茄了改切蘑菇", "A"),
            ("上面的汤交给你了", "B"),
            ("别送了", "C"),
            ("我去切蘑菇", "D"),
            ("布布切蘑菇", "A"),
            ("一二把汤端出去", "B"),
            ("一二做一碗番茄汤", "F"),
            ("布布帮我煮蘑菇汤", "F"),
            ("一二拿个蘑菇", "G"),
        ] {
            messages.push(json!({"role":"user","content":format!("玩家：{example}")}));
            messages.push(json!({"role":"assistant","content":intent}));
        }
        messages.push(json!({"role":"user","content":input}));
        let body = json!({
            "messages":messages,
            "temperature":0,"max_tokens":1,"cache_prompt":true,
            "grammar":"root ::= [A-G]",
            "chat_template_kwargs":{"enable_thinking":false}
        });
        let result = self
            .request("/v1/chat/completions", &body.to_string())
            .map_err(|_| ERROR)?;
        result["choices"][0]["message"]["content"]
            .as_str()
            .filter(|s| s.len() == 1 && "ABCDEFG".contains(s))
            .map(str::to_owned)
            .ok_or(ERROR)
    }
}

pub fn shutdown() {
    *WORKER.lock().unwrap() = None;
}

#[tauri::command]
pub async fn classify(app: tauri::AppHandle, input: String) -> Result<String, &'static str> {
    if input.len() > 1500 {
        return Err("这句话有点长，请分开说");
    }
    let dir = app.path().app_data_dir().map_err(|_| INSTALL)?.join("voice");
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = WORKER.lock().unwrap();
        if slot.is_none() {
            *slot = Some(Worker::start(&dir)?);
        }
        let result = slot.as_ref().unwrap().classify(&input);
        if result.is_err() {
            *slot = None;
        }
        result
    })
    .await
    .map_err(|_| ERROR)?
}
