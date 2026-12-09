# 扩展图表

`riffet.diagrams` 在 Riffet 的代码围栏和文件预览中离线渲染图表。Vega 和 Vega-Lite 的图表数据需内嵌在 JSON 规范中。

| 引擎 | 代码围栏语言 | 文件扩展名和后缀 |
| --- | --- | --- |
| D2 | `d2` | `.d2` |
| PlantUML | `plantuml`、`puml`、`uml`、`wsd` | `.plantuml`、`.puml`、`.wsd` |
| Graphviz | `dot`、`graphviz`、`gv` | `.dot`、`.gv` |
| Vega / Vega-Lite | `vega`、`vega-lite`、`vegalite`、`vl` | `.vega`、`.vl`、`.vega.json`、`.vl.json`、`.vega-lite.json` |

## 构建和打包

在 `plugins/diagrams/` 中运行以下命令，重新生成四个预构建的浏览器脚本。

```sh
pnpm install --frozen-lockfile --registry=https://registry.npmjs.org/
pnpm run build
```

`riffet plugin pack .` 会复制 `assets/` 中的预构建脚本。插件安装后无需 npm 运行时依赖。
