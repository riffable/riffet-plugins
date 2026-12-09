import manifest from './riffet-plugin.json';
import { type Plugin } from '@riffet/plugin-api';
import { TELEGRAM_CHANNEL } from './constants.js';
import { createTelegramProvider } from './provider.js';

export { TELEGRAM_CHANNEL };

export const channelTelegram: Plugin = {
  manifest: manifest as Plugin['manifest'],
  async activate() {
    return { imChannels: { [TELEGRAM_CHANNEL]: createTelegramProvider() } };
  },
};

export default channelTelegram;
