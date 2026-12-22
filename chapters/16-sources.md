# Первоисточники {data-kicker="ПРИЛОЖЕНИЕ Б"}

::: lead
Номера источников сохраняются между редакциями, поэтому в списке есть пропуски. Статью без ссылки ищите по авторам и названию. Для плагинов [53] найдите на GitHub репозиторий и откройте указанный коммит. В томе I разобраны внедрение инструкций, интервал Уилсона и pass@k.
:::

## Что называют агентом

::: refs
[158] Russell S., Norvig P. [Intelligent Agents](https://people.eecs.berkeley.edu/~russell/aima1e/chapter02.pdf). Artificial Intelligence: A Modern Approach, 1-е изд., гл. 2, 1995. Среда и мера результата. people.eecs.berkeley.edu/~russell/aima1e/chapter02.pdf

[159] OpenAI. [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/). Выбор инструментов, остановка и передача задачи человеку. openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/
:::

## Агенты и инструменты

::: refs
[1] Yao S., Zhao J., Yu D., Du N., Shafran I., Narasimhan K., Cao Y. ReAct: Synergizing Reasoning and Acting in Language Models. 2022. arXiv:2210.03629.

[2] Schick T. et al. Toolformer: Language Models Can Teach Themselves to Use Tools. 2023. arXiv:2302.04761.

[3] Schluntz E., Zhang B. [Building effective agents](https://www.anthropic.com/research/building-effective-agents). Anthropic, 2024.

[4] Chen M. et al. Evaluating Large Language Models Trained on Code. 2021. arXiv:2107.03374.

[5] Yao S., Shinn N., Razavi P., Narasimhan K. τ-bench: A Benchmark for Tool-Agent-User Interaction in Real-World Domains. 2024. arXiv:2406.12045.

[6] Shinn N. et al. Reflexion: Language Agents with Verbal Reinforcement Learning. 2023. arXiv:2303.11366.

[7] Model Context Protocol. Specification, версия 2025-11-25. https://modelcontextprotocol.io/specification/2025-11-25

[32] Cemri M., Pan M. Z., Yang S. et al. Why Do Multi-Agent LLM Systems Fail? NeurIPS, 2025. arXiv:2503.13657. DOI:10.52202/085713-4082.

[33] Liu N. F. et al. Lost in the Middle: How Language Models Use Long Contexts. 2023. arXiv:2307.03172.

[34] Sumers T. R. et al. Cognitive Architectures for Language Agents. 2023. arXiv:2309.02427.

:::

## Память и рантаймы агентов

::: refs

[35] OpenAI. [Codex App Server](https://learn.chatgpt.com/docs/app-server) и [руководство по AGENTS.md](https://developers.openai.com/codex/guides/agents-md).

[36] OpenAI. [Codex Memories](https://developers.openai.com/codex/memories) и [Dreaming для ChatGPT](https://openai.com/index/chatgpt-memory-dreaming/).

[37] OpenAI. Codex 0.173.0. [Фазы записи обоих поколений](https://github.com/openai/codex/tree/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/memories/write), [извлечение из потока](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/memories/write/templates/memories/stage_one_system_v2.md), [консолидация](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/memories/write/templates/memories/consolidation_v2.md), [загрузка сводки](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/memories/src/prompts.rs#L31-L63), [роль сообщения](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/memories/src/extension.rs#L56-L103) и [правила чтения](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/memories/templates/memories/read_path_v2.md).

[38] OpenAI. Codex 0.173.0, [конфигурация памяти](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/config/src/types.rs#L58-L63) и [исполнение отбора](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/state/src/runtime/memories.rs).

[39] Anthropic. Claude Code. [Память](https://code.claude.com/docs/en/memory), [контекст](https://code.claude.com/docs/en/context-window), [навыки](https://code.claude.com/docs/en/skills), [субагенты](https://code.claude.com/docs/en/sub-agents), [права](https://code.claude.com/docs/en/permissions), [журнал версий](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md).

[40] Anthropic. [Dreams в Managed Agents](https://platform.claude.com/docs/en/managed-agents/dreams), [права подключения хранилища](https://platform.claude.com/docs/en/managed-agents/memory#attach-a-memory-store-to-a-session) и [обсуждение фонового режима Claude Code](https://github.com/anthropics/claude-code/issues/39135).

[41] OpenClaw. [Слои памяти и пути чтения](https://github.com/openclaw/openclaw/blob/03019c2831f552a86d3ed0b976a0bbe83ba20e41/docs/concepts/memory-architecture.md), коммит 03019c2.

[42] OpenClaw. [Фазы Dreaming](https://docs.openclaw.ai/concepts/dreaming), [учёт происхождения и пределы удаления](https://github.com/openclaw/openclaw/blob/03019c2831f552a86d3ed0b976a0bbe83ba20e41/docs/concepts/memory-provenance.md) и [тест допуска записи к продвижению](https://github.com/openclaw/openclaw/blob/03019c2831f552a86d3ed0b976a0bbe83ba20e41/extensions/memory-core/src/short-term-promotion-provenance.test.ts#L110).

[43] Nous Research. Hermes Agent. [Память](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory), [фоновая проверка](https://hermes-agent.nousresearch.com/docs/user-guide/features/codex-app-server-runtime#self-improvement-loop-memory--skill-nudges), [Curator](https://hermes-agent.nousresearch.com/docs/user-guide/features/curator), [hermes-dreaming](https://hermes-agent.nousresearch.com/marketplace/hermes-dreaming).

[44] Letta. [MemFS](https://docs.letta.com/concepts/memfs), [Dreaming](https://docs.letta.com/configuration/memory#dreaming) и [V1 SDK](https://docs.letta.com/v1-sdk).

[45] Zep. Граф v4. [Факты](https://help.getzep.com/facts), [получение контекста](https://help.getzep.com/v4/retrieving-context), [удаление](https://help.getzep.com/v4/deleting-data-from-the-graph), [хранение](https://help.getzep.com/v4/context-retention), [безопасность](https://help.getzep.com/v4/memory-security).

[46] LangChain. LangGraph JS, Add memory. https://docs.langchain.com/oss/javascript/langgraph/add-memory

[47] Lin K. et al. Sleep-time Compute: Beyond Inference Scaling at Test-time. 2025. arXiv:2504.13171.

[48] OWASP. Top 10 for Agentic Applications, ASI06 Memory & Context Poisoning. https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/

[49] Nous Research. Hermes Agent v0.23.6. [Релиз](https://github.com/NousResearch/hermes-agent/releases/tag/v0.23.6), [память](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/user-guide/features/memory.md), [инициализация](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/agent_init.py#L1125-L1201), [проверка при загрузке](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/tools/memory_tool_store.py#L223-L258), [обновление промпта](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/system_prompt.py#L850-L868), [вызов при компактации](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/conversation_compression.py#L2996-L3034), [изоляция фонового прохода](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/background_review.py#L1097-L1115).

[50] Nous Research. [Сессии](https://hermes-agent.nousresearch.com/docs/user-guide/sessions), [хранение](https://hermes-agent.nousresearch.com/docs/developer-guide/session-storage), [компактация](https://hermes-agent.nousresearch.com/docs/developer-guide/context-compression-and-caching), [контекст проекта](https://hermes-agent.nousresearch.com/docs/user-guide/features/context-files), [профили](https://hermes-agent.nousresearch.com/docs/user-guide/profiles).

[51] Nous Research и Hindsight. [Провайдеры](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory-providers), [Honcho](https://hermes-agent.nousresearch.com/docs/user-guide/features/honcho), [интеграция Hindsight](https://hindsight.ai/oss/sdks/integrations/hermes), [интерфейс движка контекста](https://hermes-agent.nousresearch.com/docs/developer-guide/context-engine-plugin), [методы провайдера](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/memory_provider.py#L140-L163), [сборка текстового сообщения](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/turn_context.py#L115-L137) и [событие записи](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/memory_provider.py#L226-L234).

[52] Hermes Agent. [Навыки](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills), [Memory Wiki](https://github.com/NousResearch/hermes-official-plugins/tree/main/memory-wiki), [LLM Wiki](https://github.com/NousResearch/hermes-agent/tree/v0.23.6/optional-skills/research/llm-wiki), [LCM-X](https://hermes-agent.nousresearch.com/docs/plugins/hermes-lcm-x), [траектории](https://hermes-agent.nousresearch.com/docs/developer-guide/trajectory-format).

[53] Плагины Hermes на GitHub. Mnemosyne ([mnemosyne-oss/mnemosyne](https://github.com/mnemosyne-oss/mnemosyne/blob/4ec2f8f5d310973f7bfd69740d7e84a3b12b3198/integrations/hermes/README.md), коммит 4ec2f8f5d3). Mnemos ([Riley-Coyote/mnemos-mcp](https://github.com/Riley-Coyote/mnemos-mcp/blob/17ff72f12380a434102534bbdfc8b9661035ad2d/hermes-plugin/plugin.yaml), коммит 17ff72f123). Holographic ([itpartypattaya/hermes-plugin-holographic](https://github.com/itpartypattaya/hermes-plugin-holographic/blob/5afe9278670d5d5419cafdd8cc2a241500e56767/plugin.yaml), коммит 5afe927867).

[54] Memory in the Age of AI Agents. [Обзор](https://arxiv.org/abs/2512.13564).

[55] Generative Agents. [Статья](https://arxiv.org/abs/2304.03442), [код рефлексии](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/reverie/backend_server/persona/cognitive_modules/reflect.py#L99-L154), [код извлечения](https://github.com/joonspk-research/generative_agents/blob/fe05a71d3e4ed7d10bf68aa4eda6dd995ec070f4/reverie/backend_server/persona/cognitive_modules/retrieve.py#L199-L269).

[56] MemGPT и Letta. [Статья](https://arxiv.org/abs/2310.08560), [Letta Code](https://github.com/letta-ai/letta-code), [промпт MemFS](https://github.com/letta-ai/letta-code/blob/56f1f0d643a364b7c9bb3be2cb1383ea59cccc58/src/agent/prompts/letta_root_memfs.md), [документация MemFS](https://docs.letta.com/concepts/memfs).

[57] A-MEM. [Статья](https://arxiv.org/html/2502.12110v11), [код связывания и обновления записей](https://github.com/agiresearch/A-mem/blob/ceffb860f0712bbae97b184d440df62bc910ca8d/agentic_memory/memory_system.py#L590-L718), [код и эксперименты](https://github.com/WujiangXu/AgenticMemory).

[58] Mem0. [Алгоритм обновления в статье](https://arxiv.org/html/2504.19413v1#A2), [добавление в OSS](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L918-L1109), [удаление и история в OSS](https://github.com/mem0ai/mem0/blob/cae3d8cda89437863e047a311688d7f44cceef60/mem0/memory/main.py#L2116-L2142).

[59] Hindsight. [Демонстрационная статья ACL](https://aclanthology.org/2026.acl-demo.27/), [API](https://hindsight.ai/oss/developer/api/memories), [тесты инвалидации](https://github.com/hindsightai/hindsight/blob/75a7b99b197596afaad617a876341f6ea1114f5c/hindsight-api-slim/tests/test_observation_invalidation.py).

[60] Zep и Graphiti. [Статья](https://arxiv.org/abs/2501.13956), [удаление эпизода в Graphiti](https://github.com/getzep/graphiti/blob/736cc2a1bf96a375242c94d2642b5ecb1b1fe1e2/graphiti_core/graphiti.py#L2663-L2734).

[61] LongMemEval и LoCoMo. [Статья LongMemEval](https://arxiv.org/abs/2410.10813), [разметка LongMemEval](https://github.com/xiaowu0162/LongMemEval/blob/9e0b455f4ef0e2ab8f2e582289761153549043fc/README.md#L75-L88), [оценка поиска](https://github.com/xiaowu0162/LongMemEval/blob/9e0b455f4ef0e2ab8f2e582289761153549043fc/README.md#L206), [статья LoCoMo](https://aclanthology.org/2024.acl-long.747/), [набор LoCoMo](https://github.com/snap-research/locomo).

[62] MemoryAgentBench. [Статья](https://arxiv.org/abs/2507.05257), [код и данные](https://github.com/HUST-AI-HYZ/MemoryAgentBench).

[63] Memora. [Статья](https://aclanthology.org/2026.findings-acl.1337/), [код и данные](https://github.com/geniesinc/Memora).

[64] MemoryArena. [Статья](https://arxiv.org/abs/2602.16313), [код и задачи](https://github.com/ZexueHe/MemoryArena).

[65] Yang D. H. и др. MemoryDojo. 2026. [arXiv:2611.09721v1](https://arxiv.org/abs/2611.09721v1).

[66] MINJA. [Статья NeurIPS](https://papers.neurips.cc/paper_files/paper/2025/file/42a97bbd9844d2bf68596730af80bcdf-Paper-Conference.pdf).

[67] MemOS. [Статья](https://arxiv.org/html/2507.03724v3), [запись, метаданные и состояния](https://github.com/MemTensor/MemOS/blob/3a16e5fe3048a209f722806f4123fa2e533588fd/src/memos/memories/textual/item.py#L21-L151), [операции над текстовым графом](https://github.com/MemTensor/MemOS/blob/3a16e5fe3048a209f722806f4123fa2e533588fd/src/memos/memories/textual/tree.py#L789-L818).

[68] EverMemOS и EverOS. [Статья ACL](https://aclanthology.org/2026.acl-long.2125/), [каскадное удаление](https://github.com/EverMind-AI/EverOS/blob/bc271a37b61c3ebaa05feccce08479c35daac97c/src/everos/service/memory/_delete.py#L1-L25), [проверка источника при консолидации](https://github.com/EverMind-AI/EverOS/blob/bc271a37b61c3ebaa05feccce08479c35daac97c/src/everos/memory/strategies/trigger_profile_clustering.py#L74-L179).

[69] Hao X. и др. MemOps. 2026. [arXiv:2607.12893v1](https://arxiv.org/abs/2607.12893v1). Код и данные, коммит [312af65](https://github.com/MemTensor/MemOps/tree/312af65e2c7b6d1b70f062ffa8b4cde32aaf6f35).

[70] OpenAI Agents SDK. [Цикл и лимит ходов](https://openai.github.io/openai-agents-python/running_agents/), [реализация раннера](https://github.com/openai/openai-agents-python/blob/892d4ae5a57f785f18c8ada1bfd930bdc0387a29/src/agents/run.py#L305-L327) и [проверка лимита](https://github.com/openai/openai-agents-python/blob/892d4ae5a57f785f18c8ada1bfd930bdc0387a29/src/agents/run.py#L1609-L1627).

[71] LangGraph JS. [Граф и reducers](https://docs.langchain.com/oss/javascript/langgraph/graph-api), [конфликт обновлений](https://docs.langchain.com/oss/javascript/langgraph/errors/INVALID_CONCURRENT_GRAPH_UPDATE), [checkpoints и pending writes](https://docs.langchain.com/oss/javascript/langgraph/checkpointers), [возобновление из interrupt](https://docs.langchain.com/oss/javascript/langgraph/interrupts).

[72] MCP и Berkeley Function Calling Leaderboard. [Контракт Tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools), [BFCL](https://gorilla.cs.berkeley.edu/leaderboard.html).

[73] METR. [Measuring AI Ability to Complete Long Software Tasks](https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/).

[74] Temporal и AWS. [Event History](https://docs.temporal.io/workflow-execution/event), [политики повтора](https://docs.temporal.io/encyclopedia/retry-policies), [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/).

[75] OpenAI Agents SDK. [Одобрение инструментов](https://openai.github.io/openai-agents-python/human_in_the_loop/), [реализация состояния одобрения](https://github.com/openai/openai-agents-python/blob/892d4ae5a57f785f18c8ada1bfd930bdc0387a29/src/agents/run_state.py#L1430-L1452) и [передача управления](https://openai.github.io/openai-agents-python/handoffs/).

[76] OpenAI. [Running Codex safely at OpenAI](https://openai.com/index/running-codex-safely/).

[77] Anthropic. [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system).

[78] OpenTelemetry. [Семантические соглашения для GenAI](https://github.com/open-telemetry/semantic-conventions-genai/blob/366c18d5cae0644756042093a0b14061bfa47788/docs/gen-ai/gen-ai-agent-spans.md).

[79] SWE-agent. [Обработка результата и исполнения действия](https://github.com/SWE-agent/SWE-agent/blob/3ea751c087f32b16e039a2233dd6eefecef325d5/sweagent/agent/agents.py#L870-L974).

[80] METR. [Эксперимент по продуктивности разработчиков](https://arxiv.org/abs/2507.09089), [обновление дизайна эксперимента](https://metr.org/blog/2026-02-24-uplift-update/).

[81] Anthropic. Claude Code. [Рабочий цикл и сессии](https://code.claude.com/docs/en/how-claude-code-works), [контрольные точки и откат](https://code.claude.com/docs/en/checkpointing).

[82] Anthropic. Claude Code. [Хук PreToolUse и способы загрузки файлов](https://code.claude.com/docs/en/hooks#pretooluse), [разрешения и права хуков](https://code.claude.com/docs/en/permissions#extend-permissions-with-hooks), [песочница Bash](https://code.claude.com/docs/en/sandboxing).

[83] OpenAI. Codex, коммит aea60fb. [Обработчик turn/start](https://github.com/openai/codex/blob/aea60fb80a6236f7c214239622ab127bf1089018/codex-rs/app-server/src/request_processors/turn_processor.rs#L741-L797), [цикл хода и продолжение](https://github.com/openai/codex/blob/aea60fb80a6236f7c214239622ab127bf1089018/codex-rs/core/src/session/turn.rs#L648-L748).

[84] OpenAI. Codex, коммит aea60fb. [Шлюз параллельного исполнения](https://github.com/openai/codex/blob/aea60fb80a6236f7c214239622ab127bf1089018/codex-rs/core/src/tools/parallel.rs#L338-L360), [запись rollout](https://github.com/openai/codex/blob/aea60fb80a6236f7c214239622ab127bf1089018/codex-rs/rollout/src/recorder.rs), [восстановление истории](https://github.com/openai/codex/blob/aea60fb80a6236f7c214239622ab127bf1089018/codex-rs/core/src/session/rollout_reconstruction.rs#L126-L165).

[85] Nous Research. Hermes Agent, коммит 1a7d439. [Цикл](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/agent/conversation_loop.py#L1689-L1776), [сборка запроса](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/agent/turn_context.py#L1462), [разбиение пачки инструментов](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/run_agent.py#L1365-L1394).

[86] Nous Research. Hermes Agent, коммит 1a7d439. [Запись сообщений](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/agent/session_persistence.py#L280-L373), [финализация и память](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/agent/turn_finalizer.py#L623-L648), [гейт терминала](https://github.com/NousResearch/hermes-agent/blob/1a7d4395ec9550b52066669b0e84d202f5625467/tools/terminal_tool.py#L1225-L1248).

[87] OpenClaw, коммит 654b29e. [Встроенный и внешние рантаймы](https://github.com/openclaw/openclaw/blob/654b29e9f4513af50274e366805554406f7593c0/docs/agent-runtime-architecture.md), [цикл, квитанция и транскрипт](https://github.com/openclaw/openclaw/blob/654b29e9f4513af50274e366805554406f7593c0/docs/concepts/agent-loop.md#L16-L91).

[88] OpenClaw, коммит 654b29e. [Очередь](https://github.com/openclaw/openclaw/blob/654b29e9f4513af50274e366805554406f7593c0/docs/concepts/queue.md), [steering и исполнение инструментов](https://github.com/openclaw/openclaw/blob/654b29e9f4513af50274e366805554406f7593c0/packages/agent-core/src/agent-loop.ts#L242-L353), [песочница](https://docs.openclaw.ai/sandboxing).

[89] OpenCode v2, коммит 3c19371. [Подготовка промпта](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/session/prompt.ts#L34-L86), [попытка исполнения шага](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/session/runner/step.ts), [схема хранения](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/session/sql.ts#L28-L153), [claim и завершение хода](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/session/execution.ts#L84-L218).

[90] OpenCode v2, коммит 3c19371. [Композиция разрешений](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/permission/policy.ts#L51-L128), [восстановление файлов](https://github.com/anomalyco/opencode/blob/3c193711eb7d77fa2d69b6ff906afb0bd4f74b8e/packages/core/src/session/revert.ts#L25-L69).

[91] OpenWork, коммит 7036e38. [Лицензирование](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/README.md#L95-L102), [запуск управляемого OpenCode](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/apps/server/src/managed-opencode-v2.ts#L542-L573), [ответ на разрешение](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/apps/app/src/app/lib/opencode-v2-adapter.ts#L2464-L2502).

[92] OpenWork, коммит 7036e38. [Границы локального и облачного режимов](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/docs/security/openwork-architecture.md), [гарантии удалённого допуска](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/docs/session-offloading-architecture.md#L224-L254), [восстановление runner](https://github.com/different-ai/openwork/blob/7036e3807c4461ccf6059ab736e18e6528f3c86f/packages/remote-sessions/src/runner.ts#L194-L275).

[93] Pi. [Релиз 1.8.0](https://github.com/earendil-works/pi/releases/tag/v1.8.0). Снимок исходников 00ba0b0. [Агентный цикл](https://github.com/earendil-works/pi/blob/00ba0b04dd87c8b7b7db5b7c0434d327ff8f9c88/packages/agent/src/agent-loop.ts#L172-L218), [сборка контекста из ветки](https://github.com/earendil-works/pi/blob/00ba0b04dd87c8b7b7db5b7c0434d327ff8f9c88/packages/coding-agent/src/core/session-manager.ts#L579-L679), [события расширений](https://github.com/earendil-works/pi/blob/00ba0b04dd87c8b7b7db5b7c0434d327ff8f9c88/packages/coding-agent/docs/extensions.md#L306-L370).

[94] mini-SWE-agent, коммит 04d809c. [Цикл и история](https://github.com/SWE-agent/mini-swe-agent/blob/04d809ceab9df28f9adaed044884180159172930/src/minisweagent/agents/default.py#L88-L158), [локальное исполнение и сигнал завершения](https://github.com/SWE-agent/mini-swe-agent/blob/04d809ceab9df28f9adaed044884180159172930/src/minisweagent/environments/local.py#L22-L74).

[95] OpenHands Software Agent SDK, коммит 02dd2e7. [Выбор локальной или удалённой сессии](https://github.com/OpenHands/software-agent-sdk/blob/02dd2e74373ec4ef05468a8ca21920243cc1ae93/openhands-sdk/openhands/sdk/conversation/conversation.py#L176-L234), [сверка удалённых событий](https://github.com/OpenHands/software-agent-sdk/blob/02dd2e74373ec4ef05468a8ca21920243cc1ae93/openhands-sdk/openhands/sdk/conversation/impl/remote_conversation.py#L360-L474), [журнал событий](https://github.com/OpenHands/software-agent-sdk/blob/02dd2e74373ec4ef05468a8ca21920243cc1ae93/openhands-sdk/openhands/sdk/conversation/event_store.py#L82-L179).

[96] Aider, коммит 5dc9490. [Ранжирование карты](https://github.com/Aider-AI/aider/blob/5dc9490bb35f9729ef2c95d00a19ccd30c26339c/aider/repomap.py#L382-L550), [бюджет карты](https://github.com/Aider-AI/aider/blob/5dc9490bb35f9729ef2c95d00a19ccd30c26339c/aider/repomap.py#L633-L706), [передача решения от Architect к Editor](https://github.com/Aider-AI/aider/blob/5dc9490bb35f9729ef2c95d00a19ccd30c26339c/aider/coders/architect_coder.py#L6-L47).

[97] Cline. [Документация checkpoints](https://docs.cline.bot/core-workflows/checkpoints). Снимок SDK fa6a345. [Построение stash-снимка](https://github.com/cline/cline/blob/fa6a3452b84b64cf6b04c59aebdb42f1386c540a/sdk/packages/core/src/hooks/checkpoint-hooks.ts#L341-L425), [приватные ссылки](https://github.com/cline/cline/blob/fa6a3452b84b64cf6b04c59aebdb42f1386c540a/sdk/packages/core/src/hooks/checkpoint-hooks.ts#L628-L648), [сверка HEAD и восстановление](https://github.com/cline/cline/blob/fa6a3452b84b64cf6b04c59aebdb42f1386c540a/sdk/packages/core/src/session/checkpoint-restore.ts#L390-L467).

[98] Goose, коммит fa09753. [Рецепты](https://goose-docs.ai/docs/guides/recipes/), [подготовка промпта и расширений](https://github.com/aaif-goose/goose/blob/fa09753f35bfbfc42686c79b2f7e59268ceb9e56/crates/goose/src/agents/state_machine/ops_recipe.rs#L55-L126), [область расширений Summon](https://github.com/aaif-goose/goose/blob/fa09753f35bfbfc42686c79b2f7e59268ceb9e56/crates/goose/src/agents/platform_extensions/summon.rs#L1240-L1287).

[99] Browser Use, коммит 30dffbb. [Интерфейс Python REPL](https://github.com/browser-use/browser-use/blob/30dffbb9285e7bd8d2c81698d8a4712d5953ada5/browser_use/agent/loop.py#L176-L209), [получение результата из REPL](https://github.com/browser-use/browser-use/blob/30dffbb9285e7bd8d2c81698d8a4712d5953ada5/browser_use/agent/loop.py#L317-L389), [ограничение инструментов в финальном проходе](https://github.com/browser-use/browser-use/blob/30dffbb9285e7bd8d2c81698d8a4712d5953ada5/browser_use/agent/loop.py#L428-L458), [модельный судья](https://github.com/browser-use/browser-use/blob/30dffbb9285e7bd8d2c81698d8a4712d5953ada5/browser_use/agent/judge.py#L100-L154).

[100] Telegram. [Bot API, метод sendMessage](https://core.telegram.org/bots/api#sendmessage).
:::

## Надёжность распределённых систем

::: refs
[8] Stripe. Idempotent requests. Документация API. https://docs.stripe.com/api/idempotent_requests

[9] Brooker M. Exponential Backoff And Jitter. AWS Architecture Blog, 2015. https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/

[10] Nygard M. T. Release It! Design and Deploy Production-Ready Software. 2nd ed. Pragmatic Bookshelf, 2018.

[11] Garcia-Molina H., Salem K. Sagas. Proceedings of the ACM SIGMOD International Conference on Management of Data, 1987, pp. 249–259. doi:10.1145/38713.38742.

[12] Kleppmann M. Designing Data-Intensive Applications. 1st ed. O'Reilly Media, 2017. Гл. 11 «Stream Processing».
:::

## Безопасность

::: refs
[13] Saltzer J. H., Schroeder M. D. The Protection of Information in Computer Systems. Proceedings of the IEEE, 63(9), 1975, pp. 1278–1308. doi:10.1109/PROC.1975.9939.

[14] Greshake K., Abdelnabi S., Mishra S., Endres C., Holz T., Fritz M. Not what you've signed up for: Compromising Real-World LLM-Integrated Applications with Indirect Prompt Injection. 2023. arXiv:2302.12173.

[15] Willison S. Prompt injection attacks against GPT-3. 2022. https://simonwillison.net/2022/Sep/12/prompt-injection/

[16] OWASP. Top 10 for LLM Applications, редакция 2025. https://genai.owasp.org/llm-top-10/

[31] Willison S. The lethal trifecta for AI agents: private data, untrusted content, and external communication. 16.06.2025. https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
:::

## Наблюдаемость

::: refs
[17] OpenTelemetry. Traces. Документация. https://opentelemetry.io/docs/concepts/signals/traces/

[18] Dean J., Barroso L. A. The Tail at Scale. Communications of the ACM, 56(2), 2013, pp. 74–80. doi:10.1145/2408776.2408794.
:::

## Статистика и оценка

::: refs
[19] Wilson E. B. Probable Inference, the Law of Succession, and Statistical Inference. Journal of the American Statistical Association, 22(158), 1927, pp. 209–212. doi:10.1080/01621459.1927.10502953.

[20] Kapoor S., Stroebl B., Siegel Z. S., Nadgir N., Narayanan A. AI Agents That Matter. 2024. arXiv:2407.01502.

[21] McNemar Q. Note on the sampling error of the difference between correlated proportions or percentages. Psychometrika, 12(2), 1947, pp. 153–157. doi:10.1007/BF02295996.

[22] Efron B. Bootstrap Methods: Another Look at the Jackknife. The Annals of Statistics, 7(1), 1979, pp. 1–26. doi:10.1214/aos/1176344552.

[23] Cohen J. A Coefficient of Agreement for Nominal Scales. Educational and Psychological Measurement, 20(1), 1960, pp. 37–46. doi:10.1177/001316446002000104.

[24] Zheng L. et al. Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena. 2023. arXiv:2306.05685.

[25] Guo C., Pleiss G., Sun Y., Weinberger K. Q. On Calibration of Modern Neural Networks. 2017. arXiv:1706.04599.

[26] Sainz O., Campos J. A., García-Ferrero I., Etxaniz J., Lopez de Lacalle O., Agirre E. NLP Evaluation in trouble: On the Need to Measure LLM Data Contamination for each Benchmark. 2023. arXiv:2310.18018.

[27] Srivastava A. et al. Beyond the Imitation Game: Quantifying and extrapolating the capabilities of language models. 2022. arXiv:2206.04615. Набор BIG-bench.
:::

## Агенты для кода

::: refs
[28] Jimenez C. E., Yang J., Wettig A., Yao S., Pei K., Press O., Narasimhan K. SWE-bench: Can Language Models Resolve Real-World GitHub Issues? 2023. arXiv:2310.06770.

[29] Yang J., Jimenez C. E., Wettig A., Lieret K., Yao S., Narasimhan K., Press O. SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering. 2024. arXiv:2405.15793.

[30] OpenAI. Introducing SWE-bench Verified. 2024. https://openai.com/index/introducing-swe-bench-verified/
:::

## Открытые курсы, задания и среды

::: refs
[101] Stanford CS329Z, Engineering AI Agents. [Assignment 2: Building an Evaluation Task](https://github.com/cs329z/assignment2-evals).

[102] Carnegie Mellon University 11-768, AI Agents. [Assignment 2, собственные задачи, перенос в Harbor и проверка оценщика](https://github.com/cmu-agents/assignment-2/blob/main/ASSIGNMENT.md#package-your-tasks-as-harbor-environments).

[103] Hugging Face Agents Course. [Unit 3, Agentic Retrieval Augmented Generation](https://huggingface.co/learn/agents-course/unit3/agentic-rag/agentic-rag).

[104] Hugging Face Agents Course. [Итоговый проект на подмножестве GAIA](https://huggingface.co/learn/agents-course/en/unit4/introduction).

[105] ServiceNow Research. [BrowserGym, окружение и браузерные наборы](https://github.com/ServiceNow/BrowserGym).

[106] A2A Project. [Спецификация v1.0.1](https://github.com/a2aproject/A2A/blob/v1.0.1/docs/specification.md), [схема Protobuf](https://github.com/a2aproject/A2A/blob/v1.0.1/specification/a2a.proto).

[107] Google и Kaggle, 5-Day AI Agents Intensive. [Программа курса](https://www.kaggle.com/learn-guide/5-day-agents?linkId=17674402&linkId=25686144), [Day 5a: Agent2Agent Communication](https://www.kaggle.com/code/kaggle5daysofai/day-5a-agent2agent-communication).

[108] Stanford CS329A, Self-Improving AI Agents. [Программа и ссылки на исследования](https://cs329a.stanford.edu/).

[109] UC Berkeley CS294/194-196, Large Language Model Agents. [Compound AI Systems and the DSPy Framework](https://rdi.berkeley.edu/llm-agents/f24#syllabus), [слайды Омара Хаттаба](https://rdi.berkeley.edu/llm-agents-mooc/slides/dspy_lec.pdf).

[110] Carnegie Mellon University 11-768, AI Agents. [Assignment 3, обучение агента по траекториям и оценка](https://github.com/cmu-agents/assignment-3/blob/main/ASSIGNMENT.md).

[111] LangChain Academy. [Introduction to Agent Observability & Evaluations](https://academy.langchain.com/courses/intro-to-langsmith).

[112] Шваков К. [Проектирование автономных AI-агентов, Evals в CI/CD](https://kshvakov.github.io/ai-agent-course/ru/).

[114] Opsahl-Ong K., Ryan M. J., Purtell J., Broman D., Potts C., Zaharia M., Khattab O. [Optimizing Instructions and Demonstrations for Multi-Stage Language Model Programs](https://aclanthology.org/2024.emnlp-main.525/). EMNLP, 2024.

:::

## Dictator и интеграция с Telegram

::: refs
[115] TelegramMessenger/Dictator, снимок `62c0ab4`. [Архитектура VM и прокси](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/docs/architecture.md#what-isolates-the-agent), [протокол и очередь действий](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/CONTRIBUTING.md#L179-L205), [проверки маршрутизатора](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/Tools/ToolKit.swift#L213-L255), [конфигурация инструментов Hermes](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/docs/usage.md#L63-L65).

[116] Dictator. [Восстановление истории](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/AgentLink.swift#L764-L790), [сборка контекста](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/UserMemory.swift#L420-L493), [запись хода и ревизия памяти](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/UserMemory.swift#L611-L723), [подключение памяти и метки доверия](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/Harness%2BLifecycle.swift#L711-L738), [отдельная сессия ревизии](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/Harness%2BLifecycle.swift#L845-L867).

[117] Dictator. [Режимы поиска и источники памяти](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/docs/usage.md#L83-L121), [параметры сервиса Hindsight](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/DeepMemory.swift#L110-L136), [отбор и фильтрация глубокого поиска](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/DeepMemory.swift#L636-L667), [маркировка транскрипта](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/DeepMemory.swift#L718-L740), [синхронизация и удаление](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/DeepMemory.swift#L936-L1038), [инструмент `reflect_memory`](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/Tools/MemoryTools.swift#L94-L102).

[118] Dictator. [Подмешивание уроков и обработка траектории](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/ToolLearning.swift#L200-L250), [устаревание схемы и обратная связь](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/ToolLearning.swift#L341-L405), [формирование уроков](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/ToolLearning.swift#L444-L485), [сохранение и выбор рецепта](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/TurnRecipes.swift#L100-L153), [режимы и наборы оценки](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/docs/architecture.md#L156-L165).

[119] Dictator. [Команды Mac и ограничения адаптера `agent-desktop`](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/MacControl.swift#L3-L44), [проверка команд и запуск процесса](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/MacControl.swift#L164-L213), [разрешение Accessibility и подтверждение инструмента](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Sources/HarnessCore/MacMCP.swift#L954-L1003).

[120] Dictator и Telegram for macOS. [Пути расширения интерфейса](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/docs/building-ui.md#pieces), [шлюз дополнений](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Packages/LocalAgent/Sources/LocalAgent/Areas/AddonActions.swift#L15-L76), [защита встроенных экранов](https://github.com/TelegramMessenger/Dictator/blob/62c0ab41a8a41ad6bb9126b944922681b17ff928/Packages/LocalAgent/Sources/LocalAgent/Areas/LoomActions.swift#L83-L165). Снимок клиента `048f6f1`: [тест и превью](https://github.com/TelegramMessenger/telegram-macos/blob/048f6f11c77675b0ebc8a3137f4b8d9e4f2da2e7/packages/AssistantStudio/Sources/AssistantStudio/AssistantStudio.swift#L544-L601), [проверка хеша, установка и откат](https://github.com/TelegramMessenger/telegram-macos/blob/048f6f11c77675b0ebc8a3137f4b8d9e4f2da2e7/packages/AssistantStudio/Sources/AssistantStudio/AssistantStudio.swift#L695-L759), [обработчик подтверждения](https://github.com/TelegramMessenger/telegram-macos/blob/048f6f11c77675b0ebc8a3137f4b8d9e4f2da2e7/Telegram-Mac/packages-integration/hooks/LoomPluginsInstall.swift#L1217-L1241).
:::

## Методика оценки и агенты в меняющейся среде

::: refs
[130] Deshpande et al. [TRAIL: Trace Reasoning and Agentic Issue Localization](https://arxiv.org/abs/2505.08638).

[131] Zhu et al. [Establishing Best Practices for Building Rigorous Agentic Benchmarks](https://arxiv.org/abs/2507.02825).

[132] Shankar et al. [Who Validates the Validators? Aligning LLM-Assisted Evaluation of LLM Outputs with Human Preferences](https://arxiv.org/abs/2404.12272).

[133] Miller E. [Adding Error Bars to Evals: A Statistical Approach to Language Model Evaluations](https://arxiv.org/abs/2411.00640).

[134] Stanford CS329Z. [Course Project, протокол и воспроизводимость оценки](https://cs329z.stanford.edu/project.html).

[135] Barres V., Dong H., Ray S., Si X., Narasimhan K. [τ²-Bench: Evaluating Conversational Agents in a Dual-Control Environment](https://proceedings.mlr.press/v306/barres26a.html).

[136] [Gaia2: Benchmarking LLM Agents on Dynamic and Asynchronous Environments](https://arxiv.org/abs/2602.11964).

[137] Newcombe et al. [How Amazon Web Services Uses Formal Methods](https://lamport.azurewebsites.net/tla/formal-methods-amazon.pdf).

[138] Carnegie Mellon University 11-768. [Assignment 1: Build an Agent Harness](https://github.com/cmu-agents/assignment-1/blob/main/ASSIGNMENT.md).

[139] [HarnessTax: How Much Does the Harness Matter for Coding Agents?](https://arxiv.org/abs/2612.05657)

[140] Debenedetti et al. [AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents](https://arxiv.org/abs/2406.13352).

[141] Debenedetti et al. [Defeating Prompt Injections by Design](https://arxiv.org/abs/2503.18813).

[142] Princeton COS 597C. [AI Agents. Программа и материалы семинара](https://princeton-nlp.github.io/ai-agents/), осень 2026. princeton-nlp.github.io/ai-agents/

[143] LMSYS. [MT-Bench Human Judgments, оригинальная разметка, снимок f7d2896](https://huggingface.co/datasets/lmsys/mt_bench_human_judgments/tree/f7d2896d2cc5d80f8b55c2bbc722613555233c25). Лицензия CC BY 4.0.

[144] Yang et al. [CRAG: Comprehensive RAG Benchmark](https://arxiv.org/abs/2406.04744).

[145] Krishna et al. [Fact, Fetch, and Reason: A Unified Evaluation of Retrieval-Augmented Generation](https://aclanthology.org/2025.naacl-long.243/).

[146] Geifman Y., El-Yaniv R. [SelectiveNet: A Deep Neural Network with an Integrated Reject Option](https://proceedings.mlr.press/v97/geifman19a.html).

[147] Tedrake R. [Planning Under Uncertainty](https://underactuated.mit.edu/belief.html). Конспект курса MIT Underactuated Robotics, раздел о частично наблюдаемых задачах принятия решений.

:::

## Сроки хранения, персональные данные и телеметрия

::: refs
[148] OWASP. [Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html). Какие данные исключать из журнала, как проверять запись и назначать сроки хранения.

[149] OpenTelemetry. [Handling sensitive data](https://opentelemetry.io/docs/security/handling-sensitive-data/). Минимизация сбора, фильтрация и преобразование атрибутов в OpenTelemetry Collector.

[150] Information Commissioner's Office. [Right to erasure](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/). Пример раздельных сроков для прекращения использования данных и ротации резервных копий в рекомендациях британского регулятора.

[151] European Data Protection Board. [Anonymisation / pseudonymisation](https://www.edpb.europa.eu/topics/ai-and-technology/anonymisation-pseudonymisation_en). Различие между анонимизацией и псевдонимизацией.
:::

## Дежурство и восстановление сервисов

::: refs
[152] Ewaschuk R. [Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/). Наблюдение за пользовательским эффектом, внутренним состоянием и сигналы для дежурного.

[153] Stribblehill A. [Managing Incidents](https://sre.google/sre-book/managing-incidents/). Роли на инциденте, журнал решений и передача управления.

[154] Thurgood S. et al. [Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/). Окна измерения, расход бюджета ошибок и особенности оповещений при низком трафике.
:::

## Роутинг и каскады моделей

::: refs
[155] Chen L., Zaharia M., Zou J. [FrugalGPT](https://arxiv.org/abs/2305.05176). 2023. arXiv:2305.05176. Последовательные вызовы моделей с проверкой результата при заданном бюджете.

[156] Ong I. et al. [RouteLLM: Learning to Route LLMs from Preference Data](https://proceedings.iclr.cc/paper_files/paper/2025/hash/5503a7c69d48a2f86fc00b3dc09de686-Abstract-Conference.html). ICLR 2025. Препринт arXiv:2406.18665. Выбор модели до генерации по данным о предпочтениях.

[157] Dekoninck J. et al. [A Unified Approach to Routing and Cascading for LLMs](https://arxiv.org/abs/2410.10347). arXiv:2410.10347 (2024). Как оценка качества влияет на выбор следующей модели.
:::

## Как проверить исход обращения

::: refs
[161] Intercom. [Fin AI Agent reporting](https://www.intercom.com/help/en/articles/7837533-fin-ai-agent-reporting). www.intercom.com/help/en/articles/7837533-fin-ai-agent-reporting

[162] Brynjolfsson E., Li D., Raymond L. [Generative AI at Work](https://academic.oup.com/qje/article/140/2/889/7990658). The Quarterly Journal of Economics, 2025, 140(2), 889–942. DOI 10.1093/qje/qjae044. Как меняется эффект подсказок с опытом сотрудника.

[160] Anthropic. [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents). 2026. www.anthropic.com/research/demystifying-evals-for-ai-agents
:::
