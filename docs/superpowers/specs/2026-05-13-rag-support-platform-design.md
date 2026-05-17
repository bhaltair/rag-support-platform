# SaaS 客服智能知识库 RAG 平台设计

## 目标

构建一个可写进简历的全栈 RAG 项目，业务场景定位为 SaaS 产品客服知识库。项目需要能在本地运行，足够真实，能在面试中讲清楚前端、Node.js 后端、RAG、受控 Agent 工作流、异步索引和评估闭环。

这个项目不是通用聊天机器人，而是一个客服知识库平台：运营人员维护产品文档，用户围绕产品提问。系统在知识库足够支持时给出带引用的回答；当知识不足或置信度较低时，不编造答案，而是升级为客服工单。

## 产品范围

项目包含两个主要使用视角：

1. 用户侧客服问答
   - 用户询问 SaaS 产品相关问题。
   - 助手基于检索到的知识库片段回答。
   - 每条回答展示引用来源、文档标题、章节信息和置信度状态。
   - 对低置信度或知识库不支持的问题，系统升级为模拟客服工单。

2. 运营/管理员工作台
   - 运营人员上传和管理产品文档。
   - 查看文档解析、切片、索引状态。
   - 查看由失败回答或低置信度回答生成的工单。
   - 运行一组小型评估集，观察 RAG 回答质量。

初始业务域使用一个虚构 SaaS 产品，文档覆盖价格套餐、团队管理、Webhook、API Key、数据保留、账单、故障排查和第三方集成。项目需要内置种子数据，保证启动后不必手写文档也能完整演示。

## 架构

采用 TypeScript monorepo：

```text
apps/
  web/       Next.js 前端
  api/       NestJS HTTP API
  worker/    Node worker，负责异步索引和评估任务
packages/
  shared/    共享 DTO、Zod schema、常量、API 类型契约
  rag/       切片、检索、prompt 构建、引用构建、评估工具
infra/
  docker/    Docker Compose 和数据库初始化资源
```

架构上把产品 UI、API 编排、后台任务和 RAG 核心逻辑分开。这样代码边界清晰，面试时也更容易解释，不会把 RAG pipeline 混在路由处理函数里。

## 技术栈

- 前端：Next.js、TypeScript、Tailwind CSS、shadcn 风格组件
- 后端 API：NestJS、TypeScript、Prisma
- Worker：Node.js、BullMQ
- 数据库：PostgreSQL + pgvector
- 队列/缓存：Redis
- AI Provider：OpenAI chat 和 embedding API，同时提供本地 mock provider，避免没有 API key 时项目完全跑不起来
- 测试：Vitest 或 Jest 单元测试、重点 API 集成测试、覆盖演示路径的基础 Playwright E2E
- 本地运行：Docker Compose 启动 PostgreSQL、pgvector 和 Redis

## 流式回答设计

客服问答页需要支持流式输出，这是前端体验和后端工程能力的重要展示点。

前端 SSE 客户端推荐使用 `@microsoft/fetch-event-source`，而不是直接使用浏览器原生 `EventSource`。原因是这个项目的聊天接口需要 `POST`、JSON body、鉴权 header、错误重试和 `AbortController` 取消生成；原生 `EventSource` 更适合简单 GET 订阅，不适合作为本项目主方案。

备选方案：

- `@microsoft/fetch-event-source`：作为第一版默认选择。API 简单，支持 fetch 参数、POST、headers、body 和 abort signal，适合自定义 NestJS SSE 接口。
- Vercel AI SDK `useChat`：适合 Next.js 全栈项目快速接入标准 AI stream protocol，但本项目后端是独立 NestJS，并且需要自定义 retrieval、rerank、citations、ticket metadata 等事件，所以可以作为后续封装参考，不作为第一版主依赖。
- 原生 `EventSource`：只作为简单只读事件订阅备选，不用于 `/chat/stream` 主链路。

流式链路：

1. 用户在 `/chat` 发送问题。
2. 前端通过 `fetchEventSource` 调用 `POST /chat/stream`，通过 Server-Sent Events 接收事件流。
3. API 先完成问题规范化、检索和 Agent 决策，然后开始向前端推送结构化事件。
4. 前端逐步渲染 assistant message 的正文 token。
5. 回答正文输出过程中，右侧面板展示“正在检索/正在生成/正在整理引用”的状态。
6. 回答完成后，API 推送最终 citations、confidence、retrieval scores、是否创建 ticket 等元数据。
7. 前端将最终消息落到稳定状态，并允许用户查看引用来源或跳转到工单。

事件格式建议：

```text
retrieval.started
retrieval.completed
answer.delta
answer.completed
citations.completed
ticket.created
error
```

前端需要支持：

- 流式 token 追加渲染。
- 生成中 loading 状态。
- 用户中途取消生成，使用 `AbortController` 中止当前 `fetchEventSource` 请求。
- 网络中断后的错误提示和重试。
- 最终 citations 到达前，引用面板显示占位状态。
- 最终 metadata 到达后，补全置信度、来源文档和工单状态。

后端需要保证：

- SSE 输出事件是结构化 JSON，而不是纯文本拼接。
- 即使模型生成失败，也要返回可识别的 `error` 事件。
- 用户取消请求时，API 尽量中止下游模型调用或停止继续写入响应。
- 已完成的用户消息和错误状态需要持久化，方便会话恢复。

## 核心数据模型

系统需要以下核心实体：

- `Workspace`：类似租户边界。第一版可以只有一个种子 workspace，但模型上保留边界。
- `Document`：上传或种子的知识来源，包含标题、类型、标签、版本、状态和索引时间。
- `DocumentChunk`：规范化后的文本片段，包含章节信息、token 估算、embedding 向量和检索字段。
- `Conversation`：聊天会话。
- `Message`：用户/助手消息，并保存回答相关元数据。
- `Citation`：助手回答与检索 chunk 之间的引用映射。
- `Ticket`：当助手无法高置信度回答时创建的升级工单。
- `EvaluationRun`：一次离线评估执行。
- `EvaluationCaseResult`：单个评估问题的结果，包含期望来源、实际来源、回答状态、延迟和通过/失败信息。

## 文档入库

第一版支持 Markdown 和 TXT 文档上传。PDF 可以作为后续增强项，因为 PDF 解析会增加复杂度，但对第一版简历故事的提升不如评估闭环和工单升级明显。

入库流程：

1. API 接收文件上传，并创建 `queued` 状态的 `Document` 记录。
2. API 保存原始文件内容，可以放在本地开发存储路径或数据库文本字段中。
3. API 向 BullMQ 投递索引任务。
4. Worker 读取文档内容。
5. Worker 清洗文本、提取标题层级，并进行 chunk 切片。
6. Worker 使用配置的 provider 生成 embedding。
7. Worker 将 chunks 和向量写入 PostgreSQL。
8. Worker 将文档状态更新为 `indexed` 或 `failed`。

前端需要展示清晰的状态变化：queued、indexing、indexed、failed、disabled。

## RAG Pipeline

问答 pipeline 需要显式、可测试。核心链路必须覆盖：

```text
用户提问
→ 查询改写
→ 向量检索
→ metadata filter
→ rerank
→ prompt 组装
→ LLM 生成
→ 流式返回
→ 引用来源展示
```

具体流程：

1. 规范化用户问题。
2. 执行 query rewrite，把口语化、多轮上下文相关的问题改写成更适合知识库检索的独立 query。
3. 同时保留原始问题和改写 query，检索时优先使用改写 query，但回答时仍以原始用户问题为准。
4. 根据 workspace、启用状态、产品区域、文档标签、文档版本等 metadata filter 缩小检索范围。
5. 从 pgvector 执行向量检索，召回候选 chunks。
6. 对套餐名、错误码、Webhook 名称、API Key 标签等精确产品术语，增加 keyword fallback，避免完全依赖 embedding。
7. 合并向量检索和 keyword fallback 的候选结果。
8. 对候选 chunks 执行 rerank，优先选择与原始问题和改写 query 都相关、且来源更可靠的片段。
9. 基于 rerank 后的 top chunks 组装 grounded prompt。
10. 调用 LLM 生成回答。
11. 通过 SSE 流式接口返回回答正文。
12. 生成完成后返回 citations、confidence、retrieval scores 和工单状态。
13. 前端展示引用来源，包括文档标题、章节、chunk 摘要和命中分数。
14. 持久化回答元数据、引用、延迟、原始问题、改写 query、metadata filters、rerank 分数和检索分数。

最终响应结构：
   - `answer`
   - `citations`
   - `confidence`
   - `needsEscalation`
   - `followUpQuestion`

当检索上下文不足时，助手不能根据通用知识硬答。它应该明确说明知识库中没有足够信息，并在合适时触发升级工单。

## Rerank 设计

Rerank 是向量召回后的排序步骤，用来减少“召回到了相关文档但 top chunk 不够准”的问题。

第一版可以先做轻量 rerank：

- 同时参考向量相似度、keyword 命中、文档状态、章节标题匹配和 recency/version 信息。
- 对标题或 section 与问题强相关的 chunk 加权。
- 对 disabled、过期版本或低质量解析 chunk 降权或排除。
- 返回 `rerankScore` 和 `rerankReason`，方便前端调试面板和评估页面展示。

后续可以升级为模型 reranker 或 cross-encoder rerank，但第一版不强依赖外部 rerank 服务，避免项目启动成本过高。

测试需要覆盖：

- 向量分数接近时，标题/关键词更匹配的 chunk 排在前面。
- disabled 或过期文档不会进入最终 prompt。
- rerank 后的 top chunks 能保留原始 `documentId`、`section`、`score`、`rerankScore`。
- rerank 失败时回退到原始检索排序。

## Query Rewrite 设计

Query rewrite 是 RAG pipeline 中的独立步骤，用来提升多轮对话和口语化问题的检索效果。

需要处理的典型情况：

- 用户追问：“那 Pro 呢？”需要结合上一轮问题改写成“Pro 套餐包含多少团队成员/功能限制？”
- 用户口语化提问：“这个能接飞书不？”需要改写成“产品是否支持飞书集成？”
- 用户问题里有代词：“它的数据保留多久？”需要结合上下文改写成具体产品或功能的数据保留问题。
- 用户输入包含噪声：“我想问一下哈 webhook 老是验签失败咋办”需要改写成“Webhook 签名验证失败如何排查？”

设计约束：

- 改写 query 只用于检索，不直接展示为最终回答。
- 必须保存 `originalQuestion` 和 `rewrittenQuery`，方便调试和评估。
- 如果问题已经清晰，rewrite 可以返回原问题。
- 改写不能添加用户没有表达过的新意图，尤其不能擅自加入套餐、地区、合规认证等敏感限定。
- 如果多轮上下文不足以消解代词，应该保留不确定性，而不是臆测。

实现方式：

- 第一版使用轻量 LLM rewrite prompt，输入最近几轮会话和当前问题，输出 JSON：`rewrittenQuery`、`reason`、`confidence`。
- 没有 API key 时，mock provider 使用规则改写和固定样例，保证 demo 可运行。
- 对产品名、套餐名、错误码、API 名称做术语保护，避免 rewrite 把关键实体改坏。

测试需要覆盖：

- 清晰问题不被过度改写。
- 多轮追问能补全上下文。
- 口语化问题能改写成文档检索 query。
- 改写结果不会引入原问题没有的事实。
- rewrite provider 失败时回退到原始问题检索。

## 受控 Agent 工作流

Agent 层要做得克制，不做无限自主 Agent，而是作为客服工作流协调器，提供三个明确工具：

- `knowledgeSearch`
  - 输入：用户问题、workspace、可选产品区域/标签。
  - 输出：带来源元数据和分数的候选 chunks。

- `planEscalation`
  - 输入：用户问题、检索证据、置信度、会话历史。
  - 输出：升级原因、缺失信息清单、建议分类、优先级。

- `createTicket`
  - 输入：会话、用户问题、证据摘要、升级计划。
  - 输出：创建后的 ticket ID 和工单摘要。

Agent 只在回答不受支持、置信度较低，或生成结果明确需要人工客服时调用 `createTicket`。这样项目既能体现 Agent 经验，又不会假装客服机器人可以无限制自主操作。

## 前端页面

### `/chat`

主要客服问答页面。

- 左侧：会话列表。
- 中间：聊天消息流，支持 SSE 流式回答、生成中状态、取消生成和失败重试。
- 右侧：引用来源、源文档、置信度状态、检索分数和工单状态。
- 空状态展示种子示例问题。
- 不受支持的问题展示明确拒答和升级路径。
- 回答生成过程中，先流式展示正文；引用、置信度、工单状态在最终 metadata 到达后补全。

### `/knowledge`

知识库管理页面。

- 上传 Markdown/TXT 文档。
- 查看文档标题、标签、版本、状态、chunk 数量和最近索引时间。
- 启用或禁用文档。
- 触发重新索引。
- 查看文档生成的 chunks。

### `/tickets`

升级工单中心。

- 展示由 Agent 工作流创建的工单列表。
- 展示用户问题、生成的工单摘要、分类、优先级、缺失信息和关联会话。
- 展示系统检索到但不足以直接回答的证据。

### `/evaluations`

RAG 评估看板。

- 运行内置评估集。
- 展示通过率、引用命中率、未知问题正确拒答率和平均延迟。
- 展示失败样例，包括期望来源、实际引用和回答状态。

## 演示路径

README 和种子数据需要支持这条固定演示路径：

1. 使用 Docker Compose 和本地 npm scripts 启动项目。
2. 打开 `/chat`。
3. 提问：“Pro 套餐包含多少个团队成员？”
4. 助手基于价格或套餐文档回答，并展示引用。
5. 提问一个知识库没有的问题，例如：“是否支持带 HIPAA 认证的本地私有化部署？”
6. 助手拒绝编造答案，并创建客服工单。
7. 打开 `/tickets` 查看生成的工单摘要。
8. 打开 `/evaluations` 运行种子评估集。
9. 查看通过率、引用命中率、拒答正确率和失败样例。

## 错误处理

- 缺少 AI API key：使用 mock provider，并在 UI 中展示开发模式提示。
- Embedding provider 失败：索引任务标记为 failed，展示失败原因，并允许重试。
- Chat provider 失败：保存用户消息，返回友好错误，并允许重新生成。
- 检索结果为空：返回 grounded refusal，并提供升级入口。
- 文件解析失败：文档标记为 failed，并展示解析错误。
- 队列失败：保持文档状态一致，并使用 BullMQ backoff 重试。

## 测试策略

测试重点放在业务关键行为上：

- Chunking 测试：验证标题层级、overlap 和 chunk 元数据稳定。
- Retrieval 测试：验证向量检索、workspace 过滤、metadata filter、disabled 文档过滤和 keyword fallback。
- Rerank 测试：验证标题匹配、关键词命中、版本状态和回退排序。
- Query rewrite 测试：验证多轮追问补全、口语化问题改写、不过度改写和 provider 失败回退。
- Prompt/citation 测试：验证引用只能来自检索到的 chunks。
- Agent 工作流测试：验证未知问题会创建 ticket，已支持问题不会创建 ticket。
- API 集成测试：覆盖文档上传、mock worker 索引状态流转、chat 回答持久化和 ticket 创建。
- SSE 流式接口测试：验证事件顺序、`answer.delta` 增量输出、最终 metadata 补全、错误事件和取消请求处理。
- E2E smoke test：覆盖演示路径，即支持问题返回引用，未知问题创建工单。

## 简历表达

建议简历 bullet：

> 构建面向 SaaS 客服场景的全栈 RAG 知识库平台，基于 Next.js、NestJS、PostgreSQL/pgvector、Redis/BullMQ 和 OpenAI API，实现异步文档索引、引用溯源回答、受控 Agent 升级工单、客服工单生成与离线 RAG 评估。

建议面试重点：

- 为什么 Agent 要受控，而不是做成完全自主。
- 为什么文档入库通过 BullMQ 异步化，避免影响聊天延迟。
- 前端如何通过 SSE 实现流式回答、生成中状态、取消生成和引用 metadata 补全。
- pgvector 如何存储和检索 chunks，并结合 workspace 与文档状态过滤。
- 系统如何在知识不足时拒答，避免幻觉。
- 评估集如何发现检索失败和缺失引用问题。
- 项目如何通过 mock provider 在没有付费 API key 时仍可运行。

## 第一版不做的内容

- 完整企业 SSO。
- 真实支付集成。
- 生产级多租户计费。
- 复杂 PDF 表格抽取。
- 真实 Zendesk 或 Intercom 外部工单集成。
- 模型微调。
- 自主浏览器 Agent 或外部网页 Agent。

这些可以作为后续增强方向，但第一版应优先完成一个可运行、可解释、可演示的客服 RAG 闭环。
