use super::{Synth, TURN};
use std::{env, path::PathBuf, sync::atomic::Ordering, time::Instant};

#[test]
#[ignore = "requires the local Qwen3-TTS restaurant voice pack"]
fn local_agents_speech() {
    let dir = PathBuf::from(env::var_os("HOME").unwrap())
        .join("Library/Application Support/com.cabbage74.yierbuburestaurant/voice");
    let start = Instant::now();
    let voices = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../game/assets/voices.npz");
    let mut voice = Synth::start(&dir, &voices).unwrap();
    println!("Qwen3-TTS 准备耗时 {:?}", start.elapsed());
    let turn = TURN.load(Ordering::Acquire);
    let mut voices = Vec::new();
    for (actor, text, stop) in [
        ("bubu", "你的猫叫年糕，我记住啦。", false),
        ("yier", "海面上有一颗星星，跟着浪花跳舞。", true),
        ("bubu", "你的猫叫年糕，我记住啦。", false),
        ("yier", "你的猫叫年糕，我记住啦。", false),
        ("bubu", "打烊之后，我想请你来海边喝杯热茶。", true),
        ("yier", "你的猫叫年糕，我记住啦。", false),
    ] {
        let start = Instant::now();
        let mut blocks = 0;
        let mut sound = Vec::new();
        let ok = voice
            .run(actor, text, turn, |block| {
                blocks += 1;
                if blocks == 1 {
                    println!("{actor} 首包 {:?}", start.elapsed());
                }
                sound.extend(
                    block
                        .chunks_exact(2)
                        .map(|p| i16::from_le_bytes([p[0], p[1]])),
                );
                !stop
            })
            .unwrap();
        assert_eq!(ok, !stop);
        if stop {
            assert_eq!(blocks, 1);
        } else {
            assert!(blocks > 1 && (24_000..24_000 * 7).contains(&sound.len()));
            let power = sound
                .iter()
                .map(|&s| (s as f64 / 32768.0).powi(2))
                .sum::<f64>();
            let rms = (power / sound.len() as f64).sqrt();
            assert!((0.05..0.22).contains(&rms), "{actor} rms {rms}");
            assert!(sound.iter().all(|s| s.unsigned_abs() < 32767));
            voices.push(sound);
        }
    }
    assert!(voices[0] == voices[1], "布布的声音受到了上一轮影响");
    assert!(voices[2] == voices[3], "一二的声音受到了上一轮影响");
    assert!(voices[0] != voices[2], "同一句话混用了两位角色的声音");

    for actor in ["yier", "bubu"] {
        let mut samples = Vec::new();
        assert!(voice
            .run(actor, "好。", turn, |block| {
                samples.extend(
                    block
                        .chunks_exact(2)
                        .map(|p| i16::from_le_bytes([p[0], p[1]])),
                );
                true
            })
            .unwrap());
        // A faint hiss after several hundred ms of silence used to be
        // emitted as a second sound, particularly on single-word replies.
        let last = samples
            .iter()
            .rposition(|s| s.unsigned_abs() > 1600)
            .unwrap();
        assert!(last > 2400);
        assert!(samples.len() - last < 4800, "{actor} 句尾出现了多余的声音");
        assert_eq!(samples.last(), Some(&0));
    }
    assert!(!voice
        .run("bubu", "……", turn, |_| panic!("标点不应发声"))
        .unwrap());
    let mut length = 0;
    assert!(voice.run("yier", "原来是你呀。我们今天一起在海边开一家小小的餐厅，好不好？我来切菜，你去看锅。等大家都吃饱了，我们再一块儿看星星。", turn, |block| {
        length += block.len() / 2;
        true
    }).unwrap());
    assert!(
        (24_000 * 7..24_000 * 24).contains(&length),
        "长句不完整，采样点数 {length}"
    );
}
