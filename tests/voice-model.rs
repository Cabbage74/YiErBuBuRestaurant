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
        times[n / 2], times[(9 * n).div_ceil(10) - 1]
    );
    assert_eq!(n, 50);
    matches
}
