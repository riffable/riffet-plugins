# Riffet Bench

Compare model configurations on ten historical Riffet engineering cases. Each Riffet server keeps its own results and personal reviews. There is no public score upload.

Agent evaluations run in the background. Their transcripts are retained outside the regular conversation list.

## Install

Use a Riffet build with Web controls (`ui.controls`, `ui.modelPicker`, `ui.progress`), the optional `host.models.listTargets`, `host.models.generate` and targeted Agent cancellation APIs. Build from this repository root. Trusted installation grants server code the privileges of the Riffet process.

```sh
pnpm install --frozen-lockfile
riffet plugin pack plugins/bench
riffet plugin install plugins/bench/dist/riffet.bench-0.3.1.tgz --yes --trusted
```

Riffet Bench is off by default. Enable it under Settings → Plugins before opening it in the Web workbench. Start with two configurations, one coding case and one design case. Provider requests start after confirmation and continue when the page closes.

- **Call model directly** uses HTTP profiles in the auxiliary model catalog. Each tool-free turn receives the Chinese task materials and prior solution, with a 16,000 output token limit.
- **Run Agent** opens a real consultation session for each turn using the default profile and the selected project. Choose a dedicated project without sensitive files, solutions or other submissions. File access depends on the CLI. Deleting an experiment leaves Agent conversations intact.
- Five cases require human review. Vote on anonymized pairs and independently grade each submission. Only revealed grades enter named rankings. Revealing identity is permanent even if a vote is withdrawn.
- Five cases require standalone JavaScript modules. Verification uses Linux bubblewrap, prlimit and Node.js or a preinstalled Docker image named `node:24-alpine`. Positive and negative probes must both behave correctly. Only manual cases are available without a working verifier.

## Interpretation

The cases use self-contained extracts and requirements. They measure specific behaviors and proposals. Full native builds, device screenshots and actual pull request acceptance require separate validation.

The four-step queue case carries forward the candidate's own code, a reference solution or another configuration's passing code. Each step checks earlier behavior again. The entire sequence counts as one case. Results use cases with complete judgments across configurations. Automatic pass rates and personal acceptance are separate. Median duration uses jointly successful attempts. Unverified models require explicit opt-in to preview.

Optional USD rates estimate API-equivalent cost, with uncached input, output and cache traffic counted separately. Missing measurements are unknown. A spending threshold is checked after each turn and cannot cap the actual bill.

The plugin stores up to 24 experiments in its private `bench.sqlite`. Interrupted experiments are not automatically replayed. Duplicating an experiment calls providers again. Regrading previous code submissions only repeats local verification.
