import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (file) =>
  readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("版本、桌面资源和 Agent 安装入口随本版一起交付", () => {
  const { name, version } = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[""].version, version);
  assert.ok(
    read("src-tauri/Cargo.toml").includes('version = "' + version + '"'),
  );
  assert.ok(
    read("src-tauri/Cargo.lock").includes(
      'name = "' + name + '"\nversion = "' + version + '"',
    ),
  );
  assert.ok(read("README.md").includes("**V" + version + "**"));
  for (const file of ["README.md", "AGENTS.md"]) {
    const text = read(file);
    for (const arg of [
      "--plan",
      "--install",
      "--verify",
      "--web",
      "--ask-mic",
    ]) {
      assert.ok(text.includes(arg), file + " 缺少 " + arg);
    }
    assert.ok(text.includes("bash tools/install.sh"));
  }
  const config = JSON.parse(read("src-tauri/tauri.conf.json"));
  for (const source of Object.keys(config.bundle.resources)) {
    assert.ok(
      readFileSync(new URL("../src-tauri/" + source, import.meta.url)).length,
    );
  }
  assert.ok(read("src-tauri/src/Voice.swift").includes(config.identifier));
  for (const script of ["agents", "voice", "asr"]) {
    assert.ok(read("tools/install-" + script + ".sh").includes("/install.sh"));
  }
});

test(
  "安装方案、离线验收和失败恢复均不依赖本机已有模型",
  {
    skip:
      process.platform === "win32" ? "Mac 安装脚本使用 POSIX 文件锁" : false,
  },
  () => {
    execFileSync("bash", ["tools/install.sh", "--web"], { stdio: "pipe" });
    execFileSync("python3", ["-I", "-B", "tests/installation.py"], {
      stdio: "inherit",
    });
  },
);
