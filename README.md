# Riffet Official Plugins

English · [简体中文](README.zh-CN.md)

Official optional plugins for [Riffet](https://github.com/riffable/riffet).

[Riffet](https://github.com/riffable/riffet) · [Plugin Marketplace](https://riffable.github.io/riffet/plugins/) · [Plugin Guide](https://github.com/riffable/riffet/blob/main/docs/PLUGINS.md) · [Plugin Architecture](https://github.com/riffable/riffet/blob/main/docs/PLUGIN_ARCHITECTURE.md)

## Install

Install any listed plugin from **Plugins → Marketplace** in Riffet, or via CLI:

```sh
riffet plugin install <id>
```

Each plugin is versioned and released independently here and distributed through the [Riffet plugin marketplace](https://riffable.github.io/riffet/plugins/).

## Plugins

| Plugin | ID | Description | Marketplace |
| --- | --- | --- | --- |
| [`plugins/bench`](plugins/bench) | `riffet.bench` | Local model evaluation on historical Riffet engineering cases | — |
| [`plugins/appearance-paper`](plugins/appearance-paper) | `riffet.appearance-paper` | Paper color palette, Inter UI font, paper grain background, and preset | [View](https://riffable.github.io/riffet/plugins/#/riffet.appearance-paper) |
| [`plugins/litellm`](plugins/litellm) | `riffet.litellm` | LiteLLM Proxy gateway adapter and key budget usage | [View](https://riffable.github.io/riffet/plugins/#/riffet.litellm) |
| [`plugins/share-s3`](plugins/share-s3) | `riffet.share-s3` | Share publisher for S3-compatible object storage (S3, R2, MinIO) | [View](https://riffable.github.io/riffet/plugins/#/riffet.share-s3) |
| [`plugins/android`](plugins/android) | `riffet.android` | Gradle build, run configurations, device tools, and Logcat views | [View](https://riffable.github.io/riffet/plugins/#/riffet.android) |
| [`plugins/speech-local`](plugins/speech-local) | `riffet.speech-local` | Offline server speech recognition powered by sherpa-onnx | [View](https://riffable.github.io/riffet/plugins/#/riffet.speech-local) |
| [`plugins/speech-qwen`](plugins/speech-qwen) | `riffet.speech-qwen` | Deploy Qwen3-ASR for enhanced dictation on this server or a linked computer | — |
| [`plugins/channel-telegram`](plugins/channel-telegram) | `riffet.channel-telegram` | Telegram Bot IM channel with streaming drafts, topics, and inline actions | [View](https://riffable.github.io/riffet/plugins/#/riffet.channel-telegram) |
| [`plugins/mobile-turn-game`](plugins/mobile-turn-game) | `riffet.mobile-turn-game` | Turn-based card game play with a 0–999 grid, HD ROI crops, and Hearthstone / Dou Dizhu / Mahjong templates | [View](https://riffable.github.io/riffet/plugins/#/riffet.mobile-turn-game) |
| [`plugins/avatars-dicebear`](plugins/avatars-dicebear) | `riffet.avatars-dicebear` | 11 CC0 DiceBear generated avatar styles for personal profiles | [View](https://riffable.github.io/riffet/plugins/#/riffet.avatars-dicebear) |
| [`plugins/github`](plugins/github) | `riffet.github` | GitHub workbench via local `gh` CLI: Pulse, Stars, Repos, native README viewer, and multi-source discovery feed | [View](https://riffable.github.io/riffet/plugins/#/riffet.github) |
| [`plugins/icon-packs`](plugins/icon-packs) | `riffet.icon-packs` | 7 monochrome icon packs (Phosphor, Tabler, Material Symbols, Fluent, Octicons, MDI, Remix Icon) | — |
| [`plugins/diagrams`](plugins/diagrams) | `riffet.diagrams` | Offline diagram renderers for D2, PlantUML, Graphviz, and Vega / Vega-Lite | — |
| [`plugins/request-recorder`](plugins/request-recorder) | `riffet.request-recorder` | Model gateway request/response recorder *(unlisted pending host runtime hook support)* | — |

## Repository Scope

| Repository | Maintains |
| --- | --- |
| [`riffable/riffet`](https://github.com/riffable/riffet) | Plugin host, `@riffet/plugin-api` and `@riffet/plugin-web` SDKs, `riffet plugin` CLI, built-in plugins, minimal reference examples, and the marketplace site & registry (`site/plugins/registry/`) |
| `riffable/riffet-plugins` | Public official optional plugins, their tests, and shared check/release workflows |
| Author or org repositories | Third-party plugins (submitted to `site/plugins/registry/`) and private internal plugins |

When a plugin needs a new host capability, add the generic extension point in [`riffable/riffet`](https://github.com/riffable/riffet) first, then adopt the released SDK here.

## Development

Requires Node.js >= 24.19, pnpm, and the released `riffet` CLI (`npm i -g riffet`).

```sh
pnpm install

# Develop a single plugin against your local Riffet
riffet plugin dev plugins/<name>

# Validate all plugins (ID uniqueness, typecheck, tests, pack, and isolated state-dir install)
pnpm check
```

Pure resource plugins (such as `plugins/appearance-paper`) need no Node dependencies. Code plugins compile against the `@riffet/plugin-api`, `@riffet/contracts`, and `@riffet/plugin-web` archives published with each [`riffable/riffet` release](https://github.com/riffable/riffet/releases) and pinned in the root `package.json` and `pnpm-lock.yaml`.

## Releasing a Plugin

Each plugin is released independently with a tag of the form `<name>/v<version>` (for example `appearance-paper/v1.0.2`):

1. Bump `version` in `plugins/<name>/riffet-plugin.json` (and `plugins/<name>/package.json` if present) and merge to `main`.
2. Tag and push:
   ```sh
   git tag -a appearance-paper/v1.0.2 -m "appearance-paper v1.0.2"
   git push origin appearance-paper/v1.0.2
   ```
3. The Release workflow validates the plugin, packs the archive with `riffet plugin pack`, publishes the GitHub Release (checking integrity on retries), and has [`riffable/riffet`](https://github.com/riffable/riffet) rebuild the marketplace; the new version can be installed a few minutes later.

Before a new plugin's first release, add a `releases` record for it to `site/plugins/registry/` in the main repository; later versions need no change there.
