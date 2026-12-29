import { spawn } from 'node:child_process';

// Keep the native engine out of the server. Only a *resumed* voice confirms a pause:
// a trailing silence at release must never become an extra, empty ASR request.
const source = String.raw`
const path = require('node:path');
const engine = process.argv[1];
const { Vad } = require(path.join(engine, 'node_modules/sherpa-onnx-node'));
const vad = new Vad({
  sileroVad: {
    model: path.join(engine, 'silero_vad.onnx'), threshold: 0.5, minSilenceDuration: 0.55,
    minSpeechDuration: 0.25, windowSize: 512, maxSpeechDuration: 35,
  },
  sampleRate: 16000, numThreads: 1, debug: false,
}, 40);
let end = 0;
let seen = 0;
process.on('message', pcm => {
  seen += pcm.length;
  vad.acceptWaveform(Float32Array.from(pcm, x => x / 32768));
  while (!vad.isEmpty()) {
    const segment = vad.front(false);
    end = segment.start + segment.samples.length;
    vad.pop();
  }
  if (end && vad.isDetected()) {
    // Detection lags speech. Give the previous phrase 200 ms of padding and keep
    // the rest of the pause with the next phrase (at most 1.75 s including onset).
    const pause = seen - end;
    if (pause >= 0.8 * 16000) {
      process.send({ sample: Math.max(end + 3200, seen - 28000), pause });
    }
    end = 0;
  }
});
process.on('disconnect', () => process.exit(0));
`;

export function detectPauses(engine: string, onPause: (event: { sample: number; pause: number }) => void) {
  const child = spawn(process.execPath, ['-e', source, engine], {
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
  });
  function stop() {
    child.off('message', onPause);
    if (child.exitCode === null && !child.killed) child.kill();
  }
  child.on('error', stop);
  child.on('message', onPause);
  return {
    append(pcm: Int16Array) {
      // Fast replays can outpace VAD. Stop it and use the quiet split instead of
      // buffering the recording again in IPC or losing track of sample offsets.
      if (child.connected && !child.killed && !child.send(pcm.slice(), error => { if (error) stop(); })) stop();
    },
    stop,
  };
}
