# Extra Diagrams

`riffet.diagrams` adds offline rendering for fenced code blocks and file previews in Riffet. Keep Vega and Vega-Lite chart data inline in the JSON specification.

| Engine | Fence labels | File extensions and suffixes |
| --- | --- | --- |
| D2 | `d2` | `.d2` |
| PlantUML | `plantuml`, `puml`, `uml`, `wsd` | `.plantuml`, `.puml`, `.wsd` |
| Graphviz | `dot`, `graphviz`, `gv` | `.dot`, `.gv` |
| Vega / Vega-Lite | `vega`, `vega-lite`, `vegalite`, `vl` | `.vega`, `.vl`, `.vega.json`, `.vl.json`, `.vega-lite.json` |

## Build and pack

Run from `plugins/diagrams/` to regenerate the four prebuilt browser scripts.

```sh
pnpm install --frozen-lockfile --registry=https://registry.npmjs.org/
pnpm run build
```

`riffet plugin pack .` copies the prebuilt scripts from `assets/`. The installed plugin has no npm runtime dependencies.
