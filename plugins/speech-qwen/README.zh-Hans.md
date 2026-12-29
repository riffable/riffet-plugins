# Qwen ASR 引擎

在运行 Riffet 的电脑上部署 [Qwen3-ASR 1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B-hf/tree/bcd2b5b7f32b480ab5790554cfa8347f246a14f3)。听写时仍由入口服务器上的「本机语音识别」实时出字。增强识别使用录音重新转写，超时或失败时保留本机结果。

## 在哪台机器上安装

1. 在运行模型的电脑上安装并启用「本机语音识别」1.1.0 或更高版本和「Qwen ASR 引擎」。两者都要信任安装。入口服务器还需要至少一个本机模型。
2. 在这台电脑上安装 [uv](https://docs.astral.sh/uv/getting-started/installation/)，确保 Riffet 服务能找到它。打开「Qwen ASR 引擎 → 模型」，选择 CPU 或 CUDA。模型约 4.1 GB，Python 和 PyTorch 另占空间。插件会校验文件并做一次试运行。
3. 在入口服务器的「本机语音识别 → 模型」中选择 Qwen3-ASR。如果两台机器不同，先互联，在运行模型一端的「共享增强模型」中允许入口使用，再从入口「查找模型」。选用另一台机器时，录音会发到那里。

## 运行和删除

- CPU 部署面向 Apple 芯片的 Mac、Linux（glibc 2.28+，x64 或 arm64）和 Windows x64。Linux 和 Windows x64 能找到 `nvidia-smi` 时还可选择 CUDA，需要兼容 CUDA 12.6 的驱动。CPU 使用 FP32，模型权重加载后约占 8 GB 内存，另需推理空间。速度取决于设备。
- 插件用 uv 创建独立的 Python 3.11 环境，安装 PyTorch 2.8.0、Transformers 5.17.0、NumPy 2.2.6 和 OpenCC Python 0.1.7。模型和配置文件按固定版本下载并核对 SHA-256。模型和运行时均按需下载，包内不带权重。
- 推理子进程从标准输入读取音频，不监听网络端口。首次使用时加载模型，空闲 10 分钟后退出。在「模型」页删除会同时清除这份模型和虚拟环境。uv 管理的共享 Python 解释器保留。

## 已有兼容服务

也可以把 **模型所在机器** 的 Riffet 服务环境变量 `RIFFET_QWEN_SOCKET` 设为已有私有 Unix 套接字的绝对路径，再重启 Riffet。该模式优先使用已有服务，无需 uv 或重复下载。只连接自己信任的服务。移除变量并重启后，恢复使用插件管理的模型。

每次连接发送一段录音。先发 4 字节大端音频字节数和 1 字节语言长度，再发 ASCII 语言代码和 16 kHz 单声道 PCM16LE。全零头表示预热。服务返回 UTF-8 JSON `{"text":"..."}` 后关闭连接。
