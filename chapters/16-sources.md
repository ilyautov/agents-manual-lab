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

[37] OpenAI. Codex 0.173.0, извлечение, консолидация и добавление памяти в контекст. Коммит fcff6f6. https://github.com/openai/codex/tree/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/memories/write и https://github.com/openai/codex/tree/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/memories

[38] OpenAI. Codex 0.173.0, [конфигурация памяти](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/config/src/types.rs#L58-L63) и [исполнение отбора](https://github.com/openai/codex/blob/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/state/src/runtime/memories.rs).

[39] Anthropic. Claude Code. [Память](https://code.claude.com/docs/en/memory), [контекст](https://code.claude.com/docs/en/context-window), [навыки](https://code.claude.com/docs/en/skills), [субагенты](https://code.claude.com/docs/en/sub-agents), [права](https://code.claude.com/docs/en/permissions), [журнал версий](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md).

[40] Anthropic. [Dreams в Managed Agents](https://platform.claude.com/docs/en/managed-agents/dreams), [права подключения хранилища](https://platform.claude.com/docs/en/managed-agents/memory#attach-a-memory-store-to-a-session) и [обсуждение фонового режима Claude Code](https://github.com/anthropics/claude-code/issues/39135).

[41] OpenClaw. Memory architecture. https://docs.openclaw.ai/concepts/memory-architecture

[42] OpenClaw. [Dreaming](https://docs.openclaw.ai/concepts/dreaming) и [происхождение памяти](https://docs.openclaw.ai/concepts/memory-provenance).

[43] Nous Research. Hermes Agent. [Память](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory), [фоновая проверка](https://hermes-agent.nousresearch.com/docs/user-guide/features/codex-app-server-runtime#self-improvement-loop-memory--skill-nudges), [Curator](https://hermes-agent.nousresearch.com/docs/user-guide/features/curator), [hermes-dreaming](https://hermes-agent.nousresearch.com/marketplace/hermes-dreaming).

[44] Letta. [MemFS](https://docs.letta.com/concepts/memfs), [Dreaming](https://docs.letta.com/configuration/memory#dreaming) и [V1 SDK](https://docs.letta.com/v1-sdk).

[45] Zep. Граф v4. [Факты](https://help.getzep.com/facts), [получение контекста](https://help.getzep.com/v4/retrieving-context), [удаление](https://help.getzep.com/v4/deleting-data-from-the-graph), [хранение](https://help.getzep.com/v4/context-retention), [безопасность](https://help.getzep.com/v4/memory-security).

[46] LangChain. LangGraph JS, Add memory. https://docs.langchain.com/oss/javascript/langgraph/add-memory

[47] Lin K. et al. Sleep-time Compute: Beyond Inference Scaling at Test-time. 2025. arXiv:2504.13171.

[48] OWASP. Top 10 for Agentic Applications, ASI06 Memory & Context Poisoning. https://genai.owasp.org/agentic-applications-2026/asi06-memory-context-poisoning/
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
