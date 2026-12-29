# Riffet 官方插件仓库

[English](README.md) · 简体中文

[Riffet](https://github.com/riffable/riffet) 的公开官方可选插件仓库。

[Riffet 主仓](https://github.com/riffable/riffet) · [插件市场](https://riffable.github.io/riffet/plugins/) · [插件开发指南](https://github.com/riffable/riffet/blob/main/docs/PLUGINS.md) · [插件架构](https://github.com/riffable/riffet/blob/main/docs/PLUGIN_ARCHITECTURE.md)

## 安装

在 Riffet 客户端的「插件 → 市场」中直接安装，或使用命令行：

```sh
riffet plugin install <id>
```

每个插件在本仓独立定版本、发 GitHub Release，并通过 [Riffet 插件市场](https://riffable.github.io/riffet/plugins/)分发和更新。

## 插件列表

| 目录 | 插件 ID | 说明 | 插件市场 |
| --- | --- | --- | --- |
| [`plugins/bench`](plugins/bench) | `riffet.bench` | 用 Riffet 历史工程案例在本机比较模型和评审结果 | — |
| [`plugins/appearance-paper`](plugins/appearance-paper) | `riffet.appearance-paper` | 纸墨配色、Inter 字体、纸纹背景与预设 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.appearance-paper) |
| [`plugins/litellm`](plugins/litellm) | `riffet.litellm` | LiteLLM Proxy 网关适配器与 Key 预算额度 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.litellm) |
| [`plugins/share-s3`](plugins/share-s3) | `riffet.share-s3` | 发布会话分享到 S3 兼容对象存储（S3、R2、MinIO） | [查看](https://riffable.github.io/riffet/plugins/#/riffet.share-s3) |
| [`plugins/android`](plugins/android) | `riffet.android` | Android Gradle 构建、运行配置、设备工具与 Logcat 视图 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.android) |
| [`plugins/speech-local`](plugins/speech-local) | `riffet.speech-local` | 基于 sherpa-onnx 的服务器本机离线语音识别 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.speech-local) |
| [`plugins/speech-qwen`](plugins/speech-qwen) | `riffet.speech-qwen` | 在本机或互联机器上部署 Qwen3-ASR 增强听写 | — |
| [`plugins/channel-telegram`](plugins/channel-telegram) | `riffet.channel-telegram` | Telegram 机器人 IM 通道（流式回复、话题与内联按钮） | [查看](https://riffable.github.io/riffet/plugins/#/riffet.channel-telegram) |
| [`plugins/mobile-turn-game`](plugins/mobile-turn-game) | `riffet.mobile-turn-game` | 回合制卡牌游戏操作：0–999 坐标网格、高清局部裁切与炉石/斗地主/麻将模板 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.mobile-turn-game) |
| [`plugins/avatars-dicebear`](plugins/avatars-dicebear) | `riffet.avatars-dicebear` | 11 套 CC0 协议的 DiceBear 随机头像风格 | [查看](https://riffable.github.io/riffet/plugins/#/riffet.avatars-dicebear) |
| [`plugins/github`](plugins/github) | `riffet.github` | 接入本机 `gh` 账号的 GitHub 工作台：动态、收藏、仓库、原生 README 浏览与多源发现 Feed | [查看](https://riffable.github.io/riffet/plugins/#/riffet.github) |
| [`plugins/icon-packs`](plugins/icon-packs) | `riffet.icon-packs` | 7 套单色图标包（Phosphor、Tabler、Material Symbols、Fluent、Octicons、MDI、Remix Icon） | — |
| [`plugins/diagrams`](plugins/diagrams) | `riffet.diagrams` | D2、PlantUML、Graphviz 与 Vega / Vega-Lite 离线图表渲染 | — |
| [`plugins/request-recorder`](plugins/request-recorder) | `riffet.request-recorder` | 模型网关请求与响应记录器 *（待宿主运行时钩子补齐后上架）* | — |

## 与主仓的分工

| 仓库 | 维护内容 |
| --- | --- |
| [`riffable/riffet`](https://github.com/riffable/riffet) | 插件宿主、`@riffet/plugin-api` 与 `@riffet/plugin-web` SDK、`riffet plugin` 命令、随应用发布的内置插件、最小参考样例，以及市场页面与索引（`site/plugins/registry/`） |
| `riffable/riffet-plugins` | 公开的官方可选插件源码、测试，以及共用的检查与发布工作流 |
| 作者或组织自己的仓库 | 第三方插件（可向主仓 `site/plugins/registry/` 提交记录）与组织内部专用插件 |

插件需要新的宿主能力时，先在 [`riffable/riffet`](https://github.com/riffable/riffet) 补充通用扩展点并随宿主 Release 发布新 SDK，再在本仓升级依赖。

## 开发

需要 Node.js >= 24.19、pnpm 与已发布的 `riffet` CLI（`npm i -g riffet`）。

```sh
pnpm install

# 关联本机 Riffet 调试单个插件
riffet plugin dev plugins/<name>

# 全量校验（ID 唯一性、类型检查、单测、打包与独立状态目录安装）
pnpm check
```

纯资源插件（如 `plugins/appearance-paper`）不依赖 Node 工程。代码插件基于 [`riffable/riffet` Release](https://github.com/riffable/riffet/releases) 随宿主分发的 `@riffet/plugin-api`、`@riffet/contracts` 与 `@riffet/plugin-web` 归档开发，并在根目录 `package.json` 与 `pnpm-lock.yaml` 中固定版本。

## 发布单个插件

每个插件通过 `<name>/v<version>` 格式的标签独立发版（例如 `appearance-paper/v1.0.2`）：

1. 更新 `plugins/<name>/riffet-plugin.json`（及 `package.json`，如有）中的 `version` 并合并到 `main`。
2. 打标签并推送：
   ```sh
   git tag -a appearance-paper/v1.0.2 -m "appearance-paper v1.0.2"
   git push origin appearance-paper/v1.0.2
   ```
3. Release 工作流会自动校验插件、调用 `riffet plugin pack` 打包、发布 GitHub Release（重试时核对完整性摘要），再触发 [`riffable/riffet`](https://github.com/riffable/riffet) 重新构建市场，新版本几分钟后可安装。

新增插件第一次发版前，在主仓 `site/plugins/registry/` 加一条 `releases` 记录，之后的版本不用再改主仓。
