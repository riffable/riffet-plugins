Dictation runs on this Riffet server by default. Selecting a linked enhancement model sends recordings to that computer.

## Getting started

1. Open Settings › Input and, under Voice input, set Recognition to Local speech recognition.
2. Click Local models in the row below and download a model on the Models page that opens. The first download also installs the speech engine (about 10 MB). The page is also under Plugins in the sidebar, in Local speech recognition.
3. In a conversation, click the microphone at the left of the input box and speak. Click ✓ or press Enter to finish, Esc to cancel.

## Which model

| Model | While you speak | Punctuation | Download |
| --- | --- | --- | --- |
| Streaming Zipformer | Text appears as you speak | Commas and full stops at pauses only | 190 MB |
| SenseVoice | Each sentence appears once spoken | Yes, and fewer mistakes | 228 MB |

Both is best: Zipformer shows the words as you speak, and SenseVoice corrects each sentence, with punctuation, once it ends. With only one, pick Zipformer to see text as you speak, or SenseVoice for accuracy.

## Enhanced recognition

Choose a second model on the Models page. Dictation still previews locally. When recording ends, a complete second pass replaces the transcript. An offline model, restart, timeout or empty segment keeps the full local result.

- For this machine, deploy a model in an extension such as Qwen speech recognition, then select it here.
- For another machine, update Riffet and enable Local speech recognition there. Download SenseVoice or deploy an extension model there. Allow the entry server inbound access and grant it access under Share enhancement models. On the entry server, choose Find models beside the machine and select a model. The entry still needs a local model.
- The target host must identify linked callers of plugin queries. Access covers all deployed enhancement models. Audio travels in segments. Segments sent before cancellation may already have been processed. Revoke access on the target. Pairing again requires new consent.

## Good to know

- In a browser on a phone or another computer, open Riffet over HTTPS; browsers only allow the microphone there.
- Models and the engine are stored on the server, and deleting one frees its space at once. macOS and Linux (x64, arm64) are supported; musl systems such as Alpine are not.
- Models are downloaded from Hugging Face and the engine from npm, and every file is checked after download.
