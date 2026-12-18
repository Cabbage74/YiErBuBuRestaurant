# 让小熊把口语变成计划

这里是 V0.4 用来生成训练样本、训练 LoRA 和导出 GGUF 的工具。玩游戏只用打好的 [kitchen.gguf](../../src-tauri/assets/kitchen.gguf)，无需安装 Python。更新游戏时不要把训练底座放进仓库。

## 从一个请求开始

玩家说「一二把番茄切好送到我手里」。[listenAt](../../game/plans.js) 取出发话时能看到的厨房状态。[Rust 调用](../../src-tauri/src/model.rs) 把[系统提示](../../src-tauri/src/intent.txt)和下面两行发给同一台 Mac 上的推理进程。

```text
菜单番茄蘑菇|我空|上空|下空|一二闲|布布闲|刚才无
玩家：一二把番茄切好送到我手里
```

[输出格式](../../src-tauri/src/plan.gbnf) 允许生成 `一二切番茄给我`。换成「留着我自己来拿」，目标是 `一二切番茄留给我`。前者让一二走向玩家并等对方空手，后者在切好的那份菜上标记预留。多个目标以全角分号分隔，可以在同一句里给两只熊分工。解析和执行见 [plans.js](../../game/plans.js) 和 [logic.js](../../game/logic.js)。

语法只能限制输出范围。谁被叫到、锅里的汤是否换了批次、交接时是不是同一份食物，还要由游戏核对。换装、购买、存档都有各自权限边界，模型不能运行任意代码。

## 复测本地模型

先按[根目录说明](../../README.md#可选的本地语音包)安装语音包并构建桌面版。在项目根目录运行。

```sh
npm test
npm run test:voice
npm run test:model
```

- 单元测试覆盖分工、跟随、停下和恢复、改派、预留、交接、教学和识别事件。
- 语音测试使用 Mac 合成 20 段普通话，送入已安装的本地识别器，并走游戏未加载大模型时的同一条处理路径。不会打开麦克风。
- [模型测试](../../tests/voice-model.rs) 通过 Rust 和 llama.cpp 先后用[开发集](../../tests/kitchen-plans.txt)和[另写的扩展集](../../tests/kitchen-eval.txt)各 50 句，逐字比对模型的整份计划。输出的中位数和 P90 包含本机套接字往返，排除模型加载、断句、语音识别和小熊走路的时间。断言要求开发集至少 45 条、两组合计至少 90 条完全一致。每句话都使用第一关的相同空厨房，不能据此推断真人成功率。

测试打包版本或新补丁可以指定 `KITCHEN_ADAPTER`。

```sh
KITCHEN_ADAPTER="$PWD/启动餐厅.app/Contents/Resources/assets/kitchen.gguf" npm run test:model
```

## 在 Apple 芯片 Mac 上复现实验

训练使用 [mlx-community/Qwen3.5-2B-4bit](https://huggingface.co/mlx-community/Qwen3.5-2B-4bit/tree/674aaa7240b91e8012fcad5d791b7dfe5ba90207) 和 [MLX LM](https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/LORA.md)。以下命令在项目根目录执行，模型、依赖和导出文件都留在被忽略的构建目录。下载依赖和底座需要联网。示例版本与本次训练环境一致。

```sh
python3.12 -m venv src-tauri/target/tune/venv
source src-tauri/target/tune/venv/bin/activate
python -m pip install mlx==0.32.5 mlx-lm==0.32.2 gguf==0.19.0 numpy==2.5.5 transformers==5.27.1 tokenizers==0.23.3 safetensors==0.8.0 huggingface-hub==2.8.0
hf download mlx-community/Qwen3.5-2B-4bit --revision 674aaa7240b91e8012fcad5d791b7dfe5ba90207 --local-dir src-tauri/target/tune/model
python tools/tune/data.py
python tools/tune/batch_delta.py
python tools/tune/train.py
KITCHEN_ADAPTER="$PWD/src-tauri/target/tune/results/1000.gguf" npm run test:model
```

1. [data.py](data.py) 以种子 1879 合成 12,000 行「厨房状态、玩家口语、目标计划」。其中 2,724 条两步、260 条三步。去除重复句和两组测试原句，模板和表达仍有相似之处。训练不读取玩家录音、字幕或存档。
2. [train.py](train.py) 冻结底座，只训练最后 12 层中的前馈层投影和完整注意力层的 LoRA 参数，共 1,941,504 个。秩为 8，缩放为 3，等效 alpha 为 24。只计算回复和结束符上的损失。训练时用和运行时相同的聊天模板结尾，关闭思考模式。每批 8 句，种子 1809，学习率 0.00022，预热 36 步，训练 1,500 步，每 250 步导出一次。
3. [batch_delta.py](batch_delta.py) 为短序列、无初始缓存的批训练做并行计算。独立运行会和 MLX 参考实现比较前向结果与梯度。用 `--parallel 0` 可关闭此优化。
4. 导出时把 MLX 的矩阵方向和权重名转换为 llama.cpp 使用的 qwen35 LoRA。实际推理用 [Q4_K_M 量化底座](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF) 和安装脚本固定的运行库，选择结果以该组合为准。

开发集各次导出的完整匹配数依次为 39、44、46、49、48、48。V0.4 使用第 1,000 步。在另外 50 句手写口语上，选出的补丁得到 44 句完全匹配。模型仍会混淆「接我手上的汤」和「取锅里的汤」，也可能把临时委托理解成长期职责。模型测试与游戏执行测试应分开看。硬件和推理库变化可能导致结果不同。

| 核对对象 | SHA-256 |
| --- | --- |
| 训练底座 model.safetensors | `713fe7e5d3c3965f7106b0d0ee17615f7869c23c8d327996df8c1196fbcf07d5` |
| 默认训练样本 train.jsonl | `22b3c86d7884c897001a0bdda242389715fedf1d30c2fd0258337e5477bece0a` |
| V0.4 补丁 kitchen.gguf | `a52f82f1d07870698a1a253dc997336ea3fd83470cdb6ffadbc41282cb366bbf` |

补丁由本项目在 [Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) 的基础上自行微调、转换，保留 [Apache 2.0 许可](../../src-tauri/assets/QWEN-LICENSE.txt)。仓库只附带增量权重。要替换时，先分别测试候选文件，再更新应用资源和说明，重新构建桌面包。
