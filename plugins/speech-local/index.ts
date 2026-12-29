import manifest from './riffet-plugin.json';
// Local speech recognition (docs/VOICE.md §5): runs sherpa-onnx in a worker process on the server.
// Engine and models are downloaded on demand from the plugin's Models page.

import { type Plugin } from '@riffet/plugin-api';
import { SENSEVOICE } from './enhancement.js';
import { Installer } from './install.js';
import { speechLocalPage } from './page.js';
import { withEnhancement } from './segments.js';
import { targets } from './targets.js';
import type { SpeechHost } from './peer.js';
import { LocalRecognizer } from './recognizer.js';

export const speechLocal: Plugin = {
  manifest: manifest as Plugin['manifest'],
  async activate(host: SpeechHost, scope) {
    const root = await host.stateDir();
    const enhancement = await targets(root, host.links, scope);
    const installer = new Installer(root, removed => {
      if (removed) active.stop('Local speech recognition changed');
      else active.refresh();
      void syncSenseVoice().catch(() => host.logger?.warn('Could not refresh SenseVoice'));
    });
    await installer.sweep();
    const active = new LocalRecognizer(host, installer);
    let unshare: (() => void) | undefined;
    let revision = 0;
    async function syncSenseVoice() {
      const current = ++revision;
      const installed = await installer.engineInstalled() && await installer.modelInstalled('sensevoice');
      if (current !== revision || scope.signal.aborted) return;
      if (installed) {
        unshare ??= enhancement.models.service.register({
          id: SENSEVOICE, title: 'SenseVoice', transcribe: (pcm, language, signal) => active.rescore(pcm, language, signal),
        });
      } else {
        unshare?.();
        unshare = undefined;
      }
    }
    await syncSenseVoice();
    scope.onDispose(() => { installer.cancelAll(); active.stop('Local speech recognition is off'); });
    return {
      services: { enhancement: enhancement.models.service },
      queries: { 'riffet.speech-local/enhance': enhancement.receiver },
      speechRecognizer: withEnhancement(active, installer.engineDir(), enhancement.select),
      page: speechLocalPage(installer, enhancement),
      async status() {
        const ready = enhancement.models.list().length > 0 || (await active.status()).ready;
        return ready ? { state: 'ready' } : { state: 'attention', message: 'Download a model on the Models page' };
      },
    };
  },
};

export default speechLocal;
