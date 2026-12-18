"""Train on generated plans only. Context and padding never contribute to loss."""

import argparse
import math
import random
import time
import json
from pathlib import Path
import numpy as np
import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as opt
from mlx.utils import tree_flatten
from mlx_lm.utils import load_model
from mlx_lm.tuner.lora import LoRALinear
from tokenizers import Tokenizer
from batch_delta import fast, delta
from gguf import GGUFWriter


def export(root, step, model, rank, scale):
    pairs = dict(tree_flatten(model.trainable_parameters()))
    mapping = {
        "q_proj": "attn_q",
        "k_proj": "attn_k",
        "v_proj": "attn_v",
        "o_proj": "attn_output",
        "down_proj": "ffn_down",
        "up_proj": "ffn_up",
        "gate_proj": "ffn_gate",
        "out_proj": "ssm_out",
    }
    path = root / (str(step) + ".gguf")
    out = GGUFWriter(str(path), "qwen35")
    out.add_type("adapter")
    out.add_name("Kitchen plans, Chinese voice commands")
    out.add_string("adapter.type", "lora")
    out.add_float32("adapter.lora.alpha", rank * scale)
    for k, x in pairs.items():
        prefix, i, kind, p, w = k.rsplit(".", 4)
        assert w in ("lora_a", "lora_b"), k
        name = "blk." + i + "." + mapping[p] + ".weight." + w
        out.add_tensor(name, np.ascontiguousarray(np.array(x.astype(mx.float16)).T))
    out.write_header_to_file()
    out.write_kv_data_to_file()
    out.write_tensors_to_file()
    out.close()
    mx.save_safetensors(str(root / "resume.safetensors"), pairs)
    print("saved", path, round(path.stat().st_size / 1e6, 3), "MB", flush=True)


def main(a):
    random.seed(a.seed)
    np.random.seed(a.seed)
    mx.random.seed(a.seed)
    root, m = Path(a.output), Path(a.model)
    root.mkdir(parents=True, exist_ok=True)
    tok = Tokenizer.from_file(str(m / "tokenizer.json"))
    model, conf = load_model(m)
    print("loaded", len(model.layers), flush=True)
    rank = a.rank
    scale = a.scale
    model.train()
    model.freeze()
    for i, layer in enumerate(model.layers):
        if i < len(model.layers) - a.layers:
            layer.eval()
            continue
        for obj, keys in [(layer.mlp, ["up_proj", "down_proj"])] + (
            []
            if layer.is_linear
            else [(layer.self_attn, ["q_proj", "v_proj", "o_proj", "k_proj"])]
        ):
            for proj in keys:
                setattr(
                    obj,
                    proj,
                    LoRALinear.from_base(
                        getattr(obj, proj), r=rank, scale=scale, dropout=a.drop
                    ),
                )
    weights = dict(tree_flatten(model.trainable_parameters()))
    print(
        "trainable",
        len(weights),
        sum(x.size for x in weights.values()),
        list(weights.keys())[:2],
        flush=True,
    )
    assert all(k.endswith(("lora_a", "lora_b")) for k in weights)
    if a.resume:
        model.load_weights(a.resume, strict=False)
    if a.parallel:
        delta.gated_delta_ops = fast
    mx.eval(model.parameters())
    optimizer = opt.AdamW(a.lr, weight_decay=0.01)
    prompt = Path(a.system).read_text().strip()

    def ids(x):
        return tok.encode(x, add_special_tokens=False).ids

    def encode(row):
        scene, query, label = row
        src = (
            "<|im_start|>system\n"
            + prompt
            + "<|im_end|>\n<|im_start|>user\n"
            + scene
            + "\n玩家："
            + query
            + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
        )
        x = ids(src)
        y = ids(label + "<|im_end|>")
        return x + y, len(x)

    data = [encode(json.loads(r)) for r in Path(a.data).read_text().splitlines()]
    random.shuffle(data)
    print(
        "training",
        len(data),
        "lengths",
        np.percentile([len(d[0]) for d in data], [0, 50, 90, 100]),
        flush=True,
    )

    def batch(seq):
        size = len(seq)
        span = max(len(s) - p for s, p in seq)
        width = (max(len(s) for s, p in seq) + 7) // 8 * 8
        X = np.full((size, width), 248044, dtype=np.int32)
        start = np.zeros((size, span), dtype=np.int32)
        labels = np.zeros((size, span), dtype=np.int32)
        mask = np.zeros((size, span), dtype=np.float32)
        for j, (s, p) in enumerate(seq):
            X[j, : len(s)] = s
            z = len(s) - p
            start[j, :z] = np.arange(p - 1, len(s) - 1) + j * width
            labels[j, :z] = s[p:]
            mask[j, :z] = 1.0
        return [mx.array(x) for x in (X, start.ravel(), labels.ravel(), mask.ravel())]

    def loss(model, inp, sel, labels, weights):
        h = model.model(inp)
        h = h.reshape(-1, h.shape[-1])[sel]
        logits = model.model.embed_tokens.as_linear(h).astype(mx.float32)
        nll = nn.losses.cross_entropy(logits, labels)
        return (nll * weights).sum() / weights.sum()

    f = nn.value_and_grad(model, loss)
    start = time.monotonic()
    recent = []
    tokens = 0
    offset = 0
    for i in range(1, a.steps + 1):
        if offset + a.batch > len(data):
            random.shuffle(data)
            offset = 0
        mb = batch(data[offset : offset + a.batch])
        offset += a.batch
        tokens += mb[0].size
        rate = (
            a.lr
            * min(1.0, (i + 1) / a.warmup)
            * (0.35 + 0.65 * (1 + math.cos(np.pi * i / a.steps)) * 0.5)
        )
        optimizer.learning_rate = rate
        value, grads = f(model, *mb)
        grads, norm = opt.clip_grad_norm(grads, 1.0)
        optimizer.update(model, grads)
        mx.eval(value, norm, model.trainable_parameters(), optimizer.state)
        recent.append(float(value.item()))
        if i <= 4 or i % 10 == 0 or i == a.steps:
            elapsed = time.monotonic() - start
            print(
                i,
                "loss",
                round(np.mean(recent), 4),
                "norm",
                round(norm.item(), 3),
                "sec",
                round(elapsed, 1),
                "tok/s",
                round(tokens / elapsed, 1),
                "GB",
                round(mx.get_peak_memory() / 1e9, 2),
                flush=True,
            )
            assert math.isfinite(recent[-1])
            recent = []
        if i % a.save == 0 or i == a.steps:
            export(root, i, model, rank, scale)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k, v in dict(
        output="src-tauri/target/tune/results",
        model="src-tauri/target/tune/model",
        system="src-tauri/src/intent.txt",
        data="src-tauri/target/tune/train.jsonl",
        rank=8,
        scale=3.0,
        layers=12,
        steps=1500,
        batch=8,
        lr=0.00022,
        drop=0.02,
        seed=1809,
        save=250,
        warmup=36,
        parallel=1,
        resume="",
    ).items():
        p.add_argument("--" + k, type=type(v), default=v)
    main(p.parse_args())
