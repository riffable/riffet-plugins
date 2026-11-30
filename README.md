# Riffet Official Plugins

Public official optional plugins for [Riffet](https://github.com/riffable/riffet). Each plugin lives under `plugins/<name>/` with its own version, tests, and GitHub Releases, and is distributed through the Riffet plugin marketplace.

## Plugins

| Directory | ID | Description |
| --- | --- | --- |
| `plugins/appearance-paper` | `riffet.appearance-paper` | Paper color palette, Inter UI font, paper grain background, and preset |
| `plugins/litellm` | `riffet.litellm` | LiteLLM Proxy gateway adapter and key budget usage |
| `plugins/share-s3` | `riffet.share-s3` | Share publisher for S3-compatible object storage |
| `plugins/android` | `riffet.android` | Gradle build, run configurations, device tools, and Logcat views |
| `plugins/speech-local` | `riffet.speech-local` | Local server speech recognition powered by sherpa-onnx |
| `plugins/channel-telegram` | `riffet.channel-telegram` | Telegram Bot IM channel with streaming drafts, topics, and inline actions |
| `plugins/avatars-dicebear` | `riffet.avatars-dicebear` | 11 CC0 DiceBear generated avatar styles for personal profiles |
| `plugins/request-recorder` | `riffet.request-recorder` | Model gateway request/response recorder (pending host runtime hook support before listing) |

## Development

Requires Node.js >= 24.19, pnpm, and the released `riffet` CLI (`npm i -g riffet`).

```sh
pnpm install

# Develop a single plugin against your local Riffet
riffet plugin dev plugins/<name>

# Validate all plugins (ID uniqueness, typecheck, tests, pack, and isolated state-dir install)
pnpm check
```

Pure resource plugins (such as `plugins/appearance-paper`) need no Node dependencies. Code plugins typecheck against the `@riffet/plugin-api` and `@riffet/contracts` SDK archives pinned in the root `package.json` and `pnpm-lock.yaml`.

## Releasing a Plugin

Each plugin is versioned and released independently via tags of the form `<name>/v<version>` (for example `appearance-paper/v1.0.2`):

1. Bump `version` in `plugins/<name>/riffet-plugin.json` (and `plugins/<name>/package.json` if present) and merge to `main`.
2. Push the tag:
   ```sh
   git tag appearance-paper/v1.0.2
   git push origin appearance-paper/v1.0.2
   ```
3. The Release workflow verifies the tag matches `riffet-plugin.json`, packs the archive with `riffet plugin pack`, publishes the GitHub Release, and opens a marketplace PR against `riffable/riffet` updating `site/plugins/registry/<id>.json`.
