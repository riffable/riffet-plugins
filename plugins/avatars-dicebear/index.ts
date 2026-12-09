import manifest from './riffet-plugin.json';
import { type AvatarStyleProvider, type Plugin } from '@riffet/plugin-api';
import { DICEBEAR_STYLES, diceBearProvider } from './dicebear.js';

const ID = manifest.id;

export const avatarsDicebear: Plugin = {
  manifest: manifest as Plugin['manifest'],
  activate: () => ({
    avatarStyles: Object.fromEntries(
      DICEBEAR_STYLES.map((style): [string, AvatarStyleProvider] => [`${ID}/${style.name}`, diceBearProvider(style)]),
    ),
  }),
};

export default avatarsDicebear;
