# AI Agent Engineering. Architecture, Reliability and Operations (in Russian)

<a href="https://github.com/ilyautov/agents-manual-lab/releases/download/v1.9/Inzheneria_agentov.pdf"><img align="right" src="book/Cover.jpg" width="150" alt="Инженерия AI-агентов. Архитектура, надёжность и эксплуатация"></a>

**[Book in Russian (PDF, 256 pages)](https://github.com/ilyautov/agents-manual-lab/releases/download/v1.9/Inzheneria_agentov.pdf)** · [Mobile edition (HTML)](https://github.com/ilyautov/agents-manual-lab/releases/download/v1.9/Agents-mobile.html) · [Lab (ZIP)](https://github.com/ilyautov/agents-manual-lab/releases/download/v1.9/02-Agents.zip) · [Foreword in Russian](book/Foreword.md)

Read the foreword and the guide. Decide whether to issue another coupon using the records available at 11:02 on printed page 2. Write down your reply before reading the new records on page 3. Check your decision on page 4 and continue with the letter to Anna on page 5.

For offline reading on a phone, save `Agents-mobile.html` and open it in a browser. Use the contents to navigate to “Выдать купон ещё раз?”.

For the chapter labs and assessment, extract `02-Agents.zip` and open `START.html`. The lab archive is unchanged from v1.8. For the joint capstone only, see the [earlier trilogy bundle](https://github.com/ilyautov/llm-manual-lab/releases/tag/trilogy-2026.12.21-r8).

A Russian-language book on building an LLM agent and checking its effects in a simulated store, covering state machines, tool contracts, budgets, retries, human in the loop, and honest evaluation. Comes with a reproducible TypeScript laboratory. Second book in the "LLM in practice" series after [LLM Theory and AI Lab Practice](https://github.com/ilyautov/llm-manual-lab).

- [Changelog](CHANGELOG.md) · [Report an error](../../issues/new/choose)
- The book itself is Russian-only for now; this file explains the repository structure for international visitors.

## Release v1.9 · 26 December 2026

Start with `npm run refund:continue` to find a denial letter after a successful refund. For the Atlas assessment, open `agents-start.zip`, save your first ledger, then use `agents-code.zip`. Both tracks use LEDGER.md and OPEN.md. Save your TypeScript implementation and tests or your written procedure and handover before consulting the PDF and the complete lab. The separate trilogy assignment concerns a storage extension in the fictional store.

## The laboratory

Node.js 24 runs the offline TypeScript labs without extra packages. Chapter 22 replays recorded local Qwen responses. Chapters 23 and 24 cover a shift handover and a [three-stage final project](labs/shift/START.md) for engineers and managers.

```bash
npm test          # unit and book-number tests
npm run numbers   # regenerate build/numbers.json
npm run demo:agent  # end-to-end agent: approval, denial, timeout, outage, budget
npm run build:edition   # reader PDF, mobile HTML and cover
```

The build recomputes experiment results and fails on a missing substitution key. CI builds a separate proof PDF and checks the reader file against its recorded checksum.

## Series

1. [LLM Theory and AI Lab Practice](https://github.com/ilyautov/llm-manual-lab)
2. Agent Engineering (this repo)
3. [RAG: Search, Context, Answer](https://github.com/ilyautov/rag-manual-lab)

## Licenses

Book text: CC BY-NC 4.0. Laboratory code: MIT. Fonts: SIL OFL 1.1.

## Building the book

Use Node.js 24, Pandoc, Poppler and Python with PyMuPDF 2.2. Set `BOOK_PYTHON` to the Python executable. `npm run build` produces a working PDF. `npm run build:edition` creates `out/Agents-first.pdf`, `out/Agents-mobile.html` and `out/Agents-cover.jpg`. The full reader PDF is stored as `book/Inzheneria_agentov.pdf`.

`npm run build -- --check` uses Chrome to verify the proof source fingerprint and the reader PDF checksum against `book/edition.json`. Set `CHROME_PATH` on Linux and Windows.
