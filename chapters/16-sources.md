# Первоисточники {data-kicker="ПРИЛОЖЕНИЕ Б"}

::: lead
Номера в квадратных скобках в тексте ведут сюда. Для статей указан идентификатор arXiv или DOI, для документации и блогов адрес страницы. Работы, которые первая книга серии уже разбирала подробно (prompt injection, интервал Уилсона, pass@k), здесь приведены как опорные.
:::

## Агенты и инструменты

::: refs
[1] Yao S., Zhao J., Yu D., Du N., Shafran I., Narasimhan K., Cao Y. ReAct: Synergizing Reasoning and Acting in Language Models. 2022. arXiv:2210.03629.

[2] Schick T. et al. Toolformer: Language Models Can Teach Themselves to Use Tools. 2023. arXiv:2302.04761.

[3] Schluntz E., Zhang B. Building effective agents. Anthropic, 2024. https://www.anthropic.com/engineering/building-effective-agents

[4] Chen M. et al. Evaluating Large Language Models Trained on Code. 2021. arXiv:2107.03374.

[5] Yao S., Shinn N., Razavi P., Narasimhan K. τ-bench: A Benchmark for Tool-Agent-User Interaction in Real-World Domains. 2024. arXiv:2406.12045.

[6] Shinn N. et al. Reflexion: Language Agents with Verbal Reinforcement Learning. 2023. arXiv:2303.11366.

[7] Model Context Protocol. Specification, версия 2025-11-25. https://modelcontextprotocol.io/specification/2025-11-25

[32] Cemri M., Pan M. Z., Yang S. et al. Why Do Multi-Agent LLM Systems Fail? NeurIPS, 2025. arXiv:2503.13657. DOI:10.52202/085713-4082.

[33] Liu N. F. et al. Lost in the Middle: How Language Models Use Long Contexts. 2023. arXiv:2307.03172.

[34] Sumers T. R. et al. Cognitive Architectures for Language Agents. 2023. arXiv:2309.02427.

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

[49] Nous Research. Hermes Agent v0.23.6. [Релиз](https://github.com/NousResearch/hermes-agent/releases/tag/v0.23.6), [память](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/website/docs/user-guide/features/memory.md), [инициализация](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/agent_init.py#L1125-L1201), [проверка при загрузке](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/tools/memory_tool_store.py#L223-L258), [обновление промпта](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/system_prompt.py#L850-L868), [вызов при компактизации](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/conversation_compression.py#L2996-L3034), [изоляция фонового прохода](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/background_review.py#L1097-L1115).

[50] Nous Research. [Сессии](https://hermes-agent.nousresearch.com/docs/user-guide/sessions), [хранение](https://hermes-agent.nousresearch.com/docs/developer-guide/session-storage), [компактизация](https://hermes-agent.nousresearch.com/docs/developer-guide/context-compression-and-caching), [контекст проекта](https://hermes-agent.nousresearch.com/docs/user-guide/features/context-files), [профили](https://hermes-agent.nousresearch.com/docs/user-guide/profiles).

[51] Nous Research и Hindsight. [Провайдеры](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory-providers), [Honcho](https://hermes-agent.nousresearch.com/docs/user-guide/features/honcho), [интеграция Hindsight](https://hindsight.ai/oss/sdks/integrations/hermes), [интерфейс движка контекста](https://hermes-agent.nousresearch.com/docs/developer-guide/context-engine-plugin), [методы провайдера](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/memory_provider.py#L140-L163), [сборка текстового сообщения](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/turn_context.py#L115-L137) и [событие записи](https://github.com/NousResearch/hermes-agent/blob/v0.23.6/agent/memory_provider.py#L226-L234).

[52] Hermes Agent. [Навыки](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills), [Memory Wiki](https://github.com/NousResearch/hermes-official-plugins/tree/main/memory-wiki), [LLM Wiki](https://github.com/NousResearch/hermes-agent/tree/v0.23.6/optional-skills/research/llm-wiki), [LCM-X](https://hermes-agent.nousresearch.com/docs/plugins/hermes-lcm-x), [траектории](https://hermes-agent.nousresearch.com/docs/developer-guide/trajectory-format).

[53] Сторонние плагины Hermes. [Mnemosyne](https://github.com/mnemosyne-oss/mnemosyne/blob/main/integrations/hermes/README.md), [Mnemos](https://hermes-agent.nousresearch.com/marketplace/mnemos), [Holographic](https://hermes-agent.nousresearch.com/marketplace/holographic).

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

[65] MemoryDojo. [Препринт](https://arxiv.org/abs/2611.09721).

[66] MINJA. [Статья NeurIPS](https://papers.neurips.cc/paper_files/paper/2025/file/42a97bbd9844d2bf68596730af80bcdf-Paper-Conference.pdf).

[67] MemOS. [Статья](https://arxiv.org/html/2507.03724v3), [запись, метаданные и состояния](https://github.com/MemTensor/MemOS/blob/3a16e5fe3048a209f722806f4123fa2e533588fd/src/memos/memories/textual/item.py#L21-L151), [операции над текстовым графом](https://github.com/MemTensor/MemOS/blob/3a16e5fe3048a209f722806f4123fa2e533588fd/src/memos/memories/textual/tree.py#L789-L818).

[68] EverMemOS и EverOS. [Статья ACL](https://aclanthology.org/2026.acl-long.2125/), [каскадное удаление](https://github.com/EverMind-AI/EverOS/blob/bc271a37b61c3ebaa05feccce08479c35daac97c/src/everos/service/memory/_delete.py#L1-L25), [проверка источника при консолидации](https://github.com/EverMind-AI/EverOS/blob/bc271a37b61c3ebaa05feccce08479c35daac97c/src/everos/memory/strategies/trigger_profile_clustering.py#L74-L179).

[69] MemOps. [Препринт](https://arxiv.org/abs/2607.12893), [код и данные](https://github.com/MemTensor/MemOps).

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
