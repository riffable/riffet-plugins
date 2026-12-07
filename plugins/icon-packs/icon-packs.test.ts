import { readFileSync } from 'node:fs';
import { APPEARANCE_MAX_ICON_PACK_BYTES, iconPackProblem, type IconPackDocument } from '@riffet/contracts';
import { manifestSchema } from '@riffet/plugin-api/manifest';
import { describe, expect, it } from 'vitest';
import manifestJson from './riffet-plugin.json';

const manifest = manifestSchema.parse(manifestJson);
const packs = manifest.contributes?.appearance?.iconPacks ?? [];
const families = [
  ['phosphor', 'Phosphor'],
  ['tabler', 'Tabler'],
  ['material-symbols', 'Material Symbols'],
  ['fluent', 'Fluent'],
  ['octicons', 'Octicons'],
  ['mdi', 'Material Design Icons'],
  ['remix', 'Remix Icon'],
] as const;

describe('riffet.icon-packs', () => {
  it('declares all seven families as static appearance assets', () => {
    expect(manifest).toMatchObject({
      id: 'riffet.icon-packs',
      vendor: 'Riffet',
      name: 'Icon Packs',
      apiVersion: 1,
      version: '1.0.0',
      defaultEnabled: true,
      title: { 'zh-Hans': '图标包合集', en: 'Icon Packs' },
    });
    expect(manifest.entries).toBeUndefined();
    expect(packs).toEqual(families.map(([family, title]) => ({
      id: `riffet.icon-packs/${family}`,
      title: { 'zh-Hans': title, en: title },
      asset: `assets/${family}.json`,
    })));
  });

  it.each(packs)('validates $asset against the icon pack contract', ({ asset }) => {
    const bytes = readFileSync(new URL(asset, import.meta.url));
    expect(bytes.length).toBeLessThan(APPEARANCE_MAX_ICON_PACK_BYTES);
    const document: unknown = JSON.parse(bytes.toString('utf8'));
    expect(iconPackProblem(document)).toBeUndefined();
    expect(Object.keys((document as IconPackDocument).icons)).toHaveLength(97);
  });
});
