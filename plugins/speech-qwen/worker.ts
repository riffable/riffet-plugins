// The plugin bundle is one JS file. Python reads framed PCM from the parent only.
// Reuse the CUDA one-token graph across requests, clearing the cache after each utterance.
export const worker = String.raw`
import json
import struct
import sys

import numpy as np
import torch
from opencc import OpenCC
from transformers import AutoProcessor, Qwen3ASRForConditionalGeneration, StaticCache


class GreedyDecoder:
    """One serialized CUDA worker. Reuse the one-token forward graph, never another utterance's KV."""
    capacity = 1024

    @torch.inference_mode()
    def __init__(self, model):
        self.model = model
        self.cache = StaticCache(config=model.config.text_config, max_cache_len=self.capacity)
        self.token = torch.zeros((1, 1), device='cuda', dtype=torch.long)
        self.positions = torch.arange(self.capacity, device='cuda')
        eos = model.generation_config.eos_token_id
        self.eos = [eos] if isinstance(eos, int) else eos
        self.graph = torch.cuda.CUDAGraph()
        stream = torch.cuda.Stream()
        stream.wait_stream(torch.cuda.current_stream())
        with torch.cuda.stream(stream):
            for _ in range(3):
                self.step()
        torch.cuda.current_stream().wait_stream(stream)
        with torch.cuda.graph(self.graph, stream=stream):
            self.step()
        self.cache.reset()

    def step(self):
        pos = torch.as_tensor(self.cache.get_seq_length(), device='cuda').clone()
        mask = (self.positions <= pos).view(1, 1, 1, -1)
        logits = self.model(input_ids=self.token, past_key_values=self.cache, use_cache=True,
                            position_ids=pos.reshape(1, 1), attention_mask=mask).logits
        self.token.copy_(logits.argmax(-1))

    @torch.inference_mode()
    def run(self, inputs, limit):
        try:
            first = self.model(**inputs, past_key_values=self.cache, use_cache=True, logits_to_keep=1)
            self.token.copy_(first.logits.argmax(-1))
            result = []
            for _ in range(limit):
                token = self.token.item()
                if token in self.eos:
                    return result
                result.append(token)
                self.graph.replay()
            raise ValueError('incomplete output')
        finally:
            self.cache.reset()


device = sys.argv[1]
dtype = torch.float16 if device == 'cuda' else torch.float32
if device == 'cpu':
    torch.set_num_threads(min(4, torch.get_num_threads()))
simplified = OpenCC('t2s')
processor = AutoProcessor.from_pretrained('model', local_files_only=True)
model = Qwen3ASRForConditionalGeneration.from_pretrained(
    'model', local_files_only=True, dtype=dtype, attn_implementation='sdpa',
    use_safetensors=True
).eval().to(device)
decoder = None
if device == 'cuda':
    try:
        decoder = GreedyDecoder(model)
    except Exception:
        torch.cuda.empty_cache()


@torch.inference_mode()
def transcribe(pcm, language):
    audio = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768
    if pcm and not audio.any():
        return ''
    # An empty frame probes preprocessing and one real decode step during setup.
    inputs = processor.apply_transcription_request(
        audio=audio if pcm else np.zeros(16000, dtype=np.float32),
        language=language or None, return_tensors='pt'
    ).to(device, dtype=dtype)
    limit = 64 + int(len(audio) * 16 / 16000)
    if not pcm:
        model.generate(**inputs, max_new_tokens=1, do_sample=False)
        return ''
    if decoder is not None and inputs.input_ids.shape[1] + limit <= decoder.capacity:
        result = decoder.run(inputs, limit)
    else:
        ids = model.generate(**inputs, max_new_tokens=limit, do_sample=False)
        result = ids[0, inputs.input_ids.shape[1]:]
        if len(result) >= limit:
            raise ValueError('incomplete output')
    if not len(result):
        return ''
    decoded = processor.decode(result, return_format='parsed')
    text = decoded['transcription'].strip()
    if language in ('zh', 'yue') or decoded['language'] in ('Chinese', 'Cantonese'):
        return simplified.convert(text)
    return text


stream = sys.stdin.buffer
while header := stream.read(5):
    size, lang_size = struct.unpack('!IB', header)
    language = stream.read(lang_size).decode('ascii')
    pcm = stream.read(size)
    if len(pcm) != size:
        break
    print(json.dumps({'text': transcribe(pcm, language)}), flush=True)
`;
