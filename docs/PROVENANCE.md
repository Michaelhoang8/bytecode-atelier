# Source and asset provenance

The typed language, compiler, register interpreter, WebAssembly emitter, examples and control-flow visualization were implemented in this repository. The input programs are original controlled fixtures. They are not scraped code, external production workloads or performance benchmark submissions.

The original `core.js` arithmetic compiler/stack VM is retained along with its tests and legacy interface. The repository's existing Git history is preserved; the rebuild does not backdate commits or claim a different development timeline.

The graph is generated from actual IR block leaders and edges. All screenshots linked from the README are captured from the running local application; [the evidence record](evidence/screenshots.json) lists workflows, dimensions and hashes. They are not mockups. Execution reports identify their source and emitted-module hashes. No model-generated screenshot is used as runtime evidence.

IBM Plex Mono and IBM Plex Sans are served from local files under the SIL Open Font License. Their exact download URLs, byte counts and SHA-256 hashes are in [font sources](../assets/fonts/sources.json), with original license notices alongside the files. The app does not call Google Fonts at runtime.

The [job-source record](job-source.json) identifies the official Intel posting, factual verification limits and formal WebAssembly references. No employer contact, job application, commercial API or cloud resource is part of this project.
