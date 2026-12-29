# Qwen speech recognition

Deploy [Qwen3-ASR 1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B-hf/tree/bcd2b5b7f32b480ab5790554cfa8347f246a14f3) on a computer running Riffet. Local speech recognition on the entry server still streams the preview. Qwen transcribes the audio again. The entry server keeps its local result on failure or timeout.

## Set up the model

1. On the machine that will run Qwen, install and enable Local speech recognition 1.1.0 or later and Qwen speech recognition as trusted plugins. The entry server also needs at least one local speech model.
2. Install [uv](https://docs.astral.sh/uv/getting-started/installation/) where the Riffet service can find it. Open **Qwen speech recognition → Models** and choose CPU or CUDA. Allow 4.1 GB for the model plus space for Python and PyTorch. The plugin verifies the files and runs a test decode.
3. Select Qwen3-ASR under **Local speech recognition → Models** on the entry server. For a different machine, link the servers first. Under **Share enhancement models** on the machine running Qwen, allow the entry server. On the entry server, choose **Find models**. Selecting a linked machine sends audio there.

## Runtime and removal

- CPU targets include Apple silicon Macs, Linux (glibc 2.28+, x64 or arm64) and Windows x64. Linux and Windows x64 with `nvidia-smi` also offer CUDA, which requires a CUDA 12.6 compatible driver. CPU uses FP32. Allow about 8 GB RAM for the weights plus memory for inference. Speed depends on the hardware.
- uv creates a private Python 3.11 environment with PyTorch 2.8.0, Transformers 5.17.0, NumPy 2.2.6 and OpenCC Python 0.1.7. Model and configuration files are downloaded on demand at a fixed revision and checked against pinned SHA-256 digests. The plugin archive contains no model weights.
- A worker reads audio on stdin without opening a network port. It starts on demand and exits after 10 minutes idle. Deleting the model removes the managed model and virtual environment. Shared Python installations managed by uv remain available.

## Existing service

To use a trusted private Unix socket instead, set `RIFFET_QWEN_SOCKET` to its absolute path in the Riffet service environment on the model host and restart Riffet. This takes precedence over the managed model and requires no uv or second download. Unset it and restart to return to managed mode.

One request per connection. Send a four-byte big-endian PCM byte count, one byte for the ASCII language code length, the code and 16 kHz mono PCM16LE. A zero header warms the model. The service replies with UTF-8 JSON `{"text":"..."}` and closes the connection.
