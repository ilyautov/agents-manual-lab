# Agent Engineering (in Russian)

**Local edition 8, December 22, 2026.** For [this branch’s PDF](book/Inzheneria_agentov.pdf), use the accompanying `02-Agents.zip` marked `agents-2026.12.22-r8`. The public links below refer to edition 7 and its companion files.

<a href="https://github.com/ilyautov/agents-manual-lab/releases/download/v1.7/Inzheneria_agentov.pdf"><img align="right" src="book/Cover.jpg" width="150" alt="Инженерия агентов"></a>

**[Book in Russian (PDF, 226 pages)](https://github.com/ilyautov/agents-manual-lab/releases/download/v1.7/Inzheneria_agentov.pdf)** · [Lab (ZIP)](https://github.com/ilyautov/llm-manual-lab/releases/download/labs-2026.12.21-r4/02-Agents.zip) · [All three books and the joint project](https://github.com/ilyautov/llm-manual-lab/releases/tag/trilogy-2026.12.21-r7)

The first lesson takes 15–20 minutes. Open the page after the cover in the PDF. For the browser version, extract the [trilogy bundle](https://github.com/ilyautov/llm-manual-lab/releases/download/trilogy-2026.12.21-r7/LLM-Goro.zip), open its `START.html` and choose «Первое занятие».

For the chapter labs and assessment, extract `02-Agents.zip` and open the `START.html` inside that folder. The December 21 lab includes the response format in both Atlas task exports. Run `npm run demo:eval` to compare the Wilson interval width with the difference between the rounded endpoints printed in the v1.6 PDF.

A Russian-language book on building an LLM agent and checking its effects in a simulated store, covering state machines, tool contracts, budgets, retries, human in the loop, and honest evaluation. Comes with a reproducible TypeScript laboratory. Second book in the "LLM in practice" series after [LLM Theory and AI Lab Practice](https://github.com/ilyautov/llm-manual-lab).

- [Changelog](CHANGELOG.md) · [Report an error](../../issues/new/choose)
- The book itself is Russian-only for now; this file explains the repository structure for international visitors.

## Goro edition · 2026.12.21

Start with `npm run refund:continue` to find a denial letter after a successful refund. For the Atlas assessment, open `agents-start.zip`, save your first ledger, then use `agents-code.zip`. Both tracks use LEDGER.md and OPEN.md. Save your TypeScript implementation and tests or your written procedure and handover before consulting the PDF and the complete lab. The separate trilogy assignment concerns a storage extension in the fictional store.

## The laboratory

Node.js 24 runs the offline TypeScript labs without extra packages. Chapter 22 replays recorded local Qwen responses. Chapters 23 and 24 cover a shift handover and a [three-stage final project](labs/shift/START.md) for engineers and managers.

```bash
npm test          # unit and book-number tests
npm run numbers   # regenerate build/numbers.json
npm run demo:agent  # end-to-end agent: approval, denial, timeout, outage, budget
npm run build     # print the book PDF (pandoc, poppler-utils, Chrome required)
```

The build recomputes experiment results and fails on a missing substitution key. CI rebuilds the PDF on every commit.

## Series

1. [LLM Theory and AI Lab Practice](https://github.com/ilyautov/llm-manual-lab)
2. Agent Engineering (this repo)
3. [RAG: Search, Context, Answer](https://github.com/ilyautov/rag-manual-lab)

## Licenses

Book text: CC BY-NC 4.0. Laboratory code: MIT. Fonts: SIL OFL 1.1.

## Building the book

`npm run build` creates the working PDF in `out/`. The reader edition in `book/` has a separate layout. `npm run build -- --check` verifies the source fingerprint and the reader PDF checksum against `book/edition.json`.
