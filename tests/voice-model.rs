// Explicit, local-only evaluation of the same worker, template and grammar
// the Mac game uses. No microphone, user save or HTTP listening port.
use super::Worker;
use std::{env, path::PathBuf, time::Instant};

#[test]
#[ignore = "requires the optional local model pack and an Apple Silicon Mac"]
fn spoken_plans() {
    let dir = PathBuf::from(env::var_os("HOME").unwrap())
        .join("Library/Application Support/com.cabbage74.yierbuburestaurant/voice");
    let adapter = env::var_os("KITCHEN_ADAPTER")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("assets/kitchen.gguf"));
    let worker = Worker::start(&dir, &adapter).unwrap();
    worker.classify("玩家：你好").unwrap();
    let dev = evaluate(&worker, "开发集", include_str!("kitchen-plans.txt"));
    let extra = evaluate(&worker, "扩展集", include_str!("kitchen-eval.txt"));
    assert!(
        dev >= 45 && dev + extra >= 90,
        "模型输出偏离参考计划，请检查模型与补丁版本"
    );
}

fn evaluate(worker: &Worker, suite: &str, cases: &str) -> usize {
    let mut matches = 0;
    let mut times = Vec::new();
    for line in cases.lines() {
        let (words, expected) = line.split_once('|').unwrap();
        let input = format!("菜单番茄蘑菇|我空|上空|下空|一二闲|布布闲|刚才无\n玩家：{words}");
        let start = Instant::now();
        let actual = worker.classify(&input).unwrap();
        times.push(start.elapsed().as_millis());
        if actual == expected {
            matches += 1;
        } else {
            println!("「{words}」得到「{actual}」，参考「{expected}」");
        }
    }
    times.sort_unstable();
    let n = times.len();
    println!(
        "{suite}完整计划一致 {matches}/{n}，预热后模型中位数 {} ms，P90 {} ms",
        times[n / 2],
        times[(9 * n).div_ceil(10) - 1]
    );
    assert_eq!(n, 50);
    matches
}

// Drive the actual JS decision boundary over pipes. Use the same private
// worker and generation parameters as the desktop application.
#[test]
#[ignore = "requires the optional local agent pack on Mac"]
fn local_agents() {
    use std::io::{BufRead, BufReader, Write};
    use std::process::{Command, Stdio};
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let dir = PathBuf::from(env::var_os("HOME").unwrap())
        .join("Library/Application Support/com.cabbage74.yierbuburestaurant/voice");
    let size = if env::var("KITCHEN_LIGHT").is_ok() {
        "2B"
    } else {
        super::size(&dir)
    };
    let worker = Worker::launch(&dir, size, None).unwrap();
    let chef = Worker::start(&dir, &root.join("assets/kitchen.gguf")).unwrap();
    chef.classify("玩家：你好").unwrap();
    let mut game = Command::new("node")
        .arg(root.join("../tests/kitchen-agents.js"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let pipe = game.stdin.as_mut().unwrap();
    let mut times = Vec::new();
    for request in BufReader::new(game.stdout.take().unwrap()).lines() {
        let data: serde_json::Value = serde_json::from_str(&request.unwrap()).unwrap();
        if data["op"] == "classify" {
            let plan = chef.classify(data["input"].as_str().unwrap()).unwrap();
            writeln!(pipe, "{}", serde_json::to_string(&plan).unwrap()).unwrap();
            continue;
        }
        let choices: Vec<String> = serde_json::from_value(data["choices"].clone()).unwrap();
        let start = Instant::now();
        let history =
            serde_json::from_value::<Vec<[String; 2]>>(data["history"].clone()).unwrap_or_default();
        let prefix = std::cell::RefCell::new(None);
        let emit = |value: &str| {
            assert!(prefix.replace(Some(value.to_owned())).is_none());
        };
        let answer = worker
            .think(
                data["system"].as_str().unwrap(),
                data["input"].as_str().unwrap(),
                &choices,
                &history,
                data.get("preview").map(|_| &emit as &dyn Fn(&str)),
            )
            .unwrap();
        if let Some(head) = prefix.into_inner() {
            assert!(choices.is_empty() && answer.starts_with(&head));
        }
        if !choices.is_empty() {
            times.push(start.elapsed().as_millis());
        }
        writeln!(pipe, "{}", serde_json::to_string(&answer).unwrap()).unwrap();
    }
    assert!(game.wait().unwrap().success());
    assert!(!times.is_empty());
    times.sort_unstable();
    println!(
        "{size} 限定选项共 {} 次，中位 {} ms，P90 {} ms",
        times.len(),
        times[times.len() / 2],
        times[(9 * times.len()).div_ceil(10) - 1]
    )
}

#[test]
fn split_speech_is_decoded_once() {
    use std::cell::RefCell;
    let head = "海边的一颗小星星，掉到茶杯里了。";
    let events = [head, "一二捞起了它。", "布布把茶杯递给我。"]
        .map(|text| {
            format!(
                "data: {}\n\n",
                serde_json::json!({"choices":[{"delta":{"content":text}}]})
            )
        })
        .concat()
        + "data: [DONE]\n\n";
    let mut data = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n".to_vec();
    for bytes in events.as_bytes().chunks(7) {
        data.extend(format!("{:x}\r\n", bytes.len()).as_bytes());
        data.extend(bytes);
        data.extend(b"\r\n");
    }
    let first = RefCell::new(vec![]);
    let result =
        super::stream_reply(&data[..], &|s| first.borrow_mut().push(s.to_owned())).unwrap();
    assert_eq!(first.into_inner(), [head]);
    assert_eq!(result, format!("{head}一二捞起了它。布布把茶杯递给我。"));
    assert!(super::stream_reply(&data[..data.len() - 10], &|_| {}).is_err());
}
