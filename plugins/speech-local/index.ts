import manifest from './riffet-plugin.json';
// Local speech recognition (docs/VOICE.md §5): runs sherpa-onnx in a worker process on the server.
// Engine and models are downloaded on demand from the plugin's Models page.

import { type Plugin } from '@riffet/plugin-api';
import { Installer } from './install.js';
import { speechLocalPage } from './page.js';
import { MODELS } from './pins.js';
import { LocalRecognizer } from './recognizer.js';

export const speechLocal: Plugin = {
  manifest: manifest as Plugin['manifest'],
  async activate(host, scope) {
    let recognizer: LocalRecognizer | undefined;
    const installer = new Installer(await host.stateDir(), removed => (removed ? recognizer?.stop('Local speech recognition changed') : recognizer?.refresh()));
    await installer.sweep();
    recognizer = new LocalRecognizer(host, installer);
    const active = recognizer;
    scope.onDispose(() => { installer.cancelAll(); active.stop('Local speech recognition is off'); });
    return {
      speechRecognizer: active,
      page: speechLocalPage(installer),
      async status() {
        const ready = await installer.engineInstalled() && (await Promise.all(MODELS.map(pin => installer.modelInstalled(pin.id)))).some(Boolean);
        return ready ? { state: 'ready' } : { state: 'attention', message: 'Download a model on the Models page' };
      },
    };
  },
};

export default speechLocal;
