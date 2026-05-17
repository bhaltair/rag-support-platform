# 智能客服 RAG 知识库问答平台

这是一个本地可运行的全栈 RAG 示例项目，面向 SaaS 客服知识库问答场景。项目包含 Next.js 聊天前端、NestJS API、BullMQ 异步索引 Worker、共享 TypeScript 包、PostgreSQL/pgvector、Redis、演示产品文档、低置信度工单升级和离线评测接口。

## 本地启动

项目使用 pnpm workspace。运行任何应用或验证命令前，需要先安装依赖。

1. 复制环境变量文件：

   ```bash
   cp .env.example .env
   ```

2. 启动基础设施：

   ```bash
   docker compose up -d
   ```

3. 安装依赖：

   ```bash
   pnpm install
   ```

4. 生成 Prisma Client 并应用数据库结构：

   ```bash
   pnpm db:generate
   pnpm db:migrate
   ```

5. 构建共享包，并导入演示工作区和知识库文档：

   ```bash
   pnpm db:seed
   ```

   根目录的 `db:seed` 会先构建 `@rag-support/shared` 和 `@rag-support/rag`，再执行 API 的 seed 脚本，因为 seed 流程会用到 RAG 的文档切片和 embedding 工具。

6. 启动前端、API 和 Worker：

   ```bash
   pnpm dev
   ```

常用单进程命令：

```bash
pnpm dev:web
pnpm dev:api
pnpm dev:worker
```

默认本地地址：

- 前端：`http://localhost:3000`
- API：`http://localhost:4000`
- 问答页：`http://localhost:3000/chat`
- 知识库页：`http://localhost:3000/knowledge`
- 工单页：`http://localhost:3000/tickets`
- 评测页：`http://localhost:3000/evaluations`

## 环境变量

`.env.example` 提供了本地默认配置：

```env
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/rag_support"
REDIS_URL="redis://localhost:6379"
AI_PROVIDER="deepseek"
DEEPSEEK_API_KEY=""
DEEPSEEK_BASE_URL="https://api.deepseek.com"
DEEPSEEK_MODEL="deepseek-v4-flash"
DEEPSEEK_REWRITE_MODEL="deepseek-v4-flash"
DEEPSEEK_THINKING="disabled"
EMBEDDING_API_KEY=""
EMBEDDING_BASE_URL="https://api.openai.com/v1"
EMBEDDING_MODEL="text-embedding-3-small"
EMBEDDING_DIMENSIONS="1536"
NEXT_PUBLIC_API_BASE_URL="http://localhost:4000"
```

Provider 要求：

- 回答生成使用 DeepSeek Chat Completions，通过 `DEEPSEEK_API_KEY` 配置。
- 文档索引和用户查询向量化使用 OpenAI-compatible embeddings endpoint，通过 `EMBEDDING_API_KEY` 配置。
- 当前 pgvector 字段默认是 1536 维，所以 `EMBEDDING_DIMENSIONS` 必须和 embedding 模型输出维度一致。
- 运行时没有 mock provider。`pnpm db:seed`、Worker 索引和聊天检索都需要真实 embedding 配置。

## 项目结构

```text
apps/web        Next.js 前端：问答、知识库、工单、评测页面
apps/api        NestJS API：文档、RAG 检索、聊天 SSE、工单、评测接口
apps/worker     BullMQ 文档索引 Worker
packages/rag    框架无关的 RAG 工具：chunk、query rewrite、rerank、prompt、citation、embedding
packages/shared 共享 DTO 和流式事件类型
infra/db        PostgreSQL/pgvector 初始化脚本
seed/knowledge  演示 SaaS 产品文档
```

运行时流程：

1. `apps/web` 通过 `NEXT_PUBLIC_API_BASE_URL` 调用 `apps/api`。
2. `apps/api` 将文档、会话、工单和 chunk 存入 PostgreSQL。
3. 文档创建后，会把 `index-document` 任务写入 Redis/BullMQ 队列。
4. `apps/worker` 消费索引任务，切分 Markdown，调用真实 embedding 服务生成向量，并写入 pgvector。
5. 用户提问时，API 调用 DeepSeek 做 query rewrite 和 metadata filter 提取，再执行向量检索、关键词召回、rerank、prompt 组装、DeepSeek 流式生成、引用来源展示和低置信度工单升级。

## RAG 链路

RAG 核心分为两层：

- `packages/rag`：纯工具层，不依赖 NestJS，负责 chunk、query rewrite prompt/parser、rerank、prompt、citation、embedding provider。
- `apps/api` 和 `apps/worker`：应用编排层，负责调用模型、数据库、队列和 SSE。

完整链路：

1. 文档从 `seed/knowledge` 的 Markdown 文件或文档 API 进入系统。
2. Documents Service 将文档保存为 `queued` 状态，并创建 `index-document` 队列任务。
3. Worker 将文档标记为 `indexing`，按 Markdown 标题结构切 chunk，删除旧 chunk，调用配置的 embedding provider 生成向量，写入 `DocumentChunk.embedding`，最后将文档标记为 `indexed`。
4. Chat Service 调用 DeepSeek 做 query rewrite，生成 standalone question、intent 和 metadata filters。
5. 检索阶段结合 pgvector 向量检索、keyword fallback、workspace filter 和 metadata filter。
6. 候选结果去重后，按关键词命中、标题/章节命中和原始向量分数做 rerank。
7. Prompt Builder 将 top chunks 格式化为 grounded context。
8. DeepSeek 通过 SSE 流式生成答案，前端逐 token 渲染。
9. Citation Builder 将检索片段转换为前端可展示的引用来源。
10. 如果检索置信度较低或知识库不支持该问题，Support Agent 会创建客服工单。

## SSE 流式输出

聊天接口：

```text
POST /chat/stream
```

Controller 会按 Server-Sent Events 写出这些事件：

```text
retrieval.started
retrieval.completed
answer.delta
answer.completed
citations.completed
ticket.created
error
```

`answer.delta` 会出现多次，表示 LLM 正在流式输出。前端使用 `@microsoft/fetch-event-source` 发送 POST 请求，追加增量回答，收集引用来源，并通过 `AbortController` 支持停止生成。

## 演示路径

完成本地配置后，运行：

```bash
pnpm dev
```

然后按以下流程测试：

1. 打开 `http://localhost:3000/chat`。
2. 提问：`Pro 套餐包含多少名团队成员？`
3. 确认回答会流式输出，并引用“价格与套餐”文档。
4. 提问：`Webhook 签名校验失败应该检查什么？`
5. 确认回答引用“Webhook 集成”文档。
6. 提问：`你们是否支持 HIPAA 认证的本地私有化部署？`
7. 确认助手不会编造知识库中不存在的内容，并创建客服工单。
8. 打开 `/knowledge` 查看已索引文档。
9. 打开 `/tickets` 查看自动创建的升级工单。
10. 打开 `/evaluations` 查看或运行评测结果。

## 日志观察

导入文档时可以观察 embedding 是否成功：

```bash
pnpm db:seed
```

成功时会看到类似日志：

```text
[embedding] request
[embedding] success { model: 'text-embedding-3-small', dimensions: 1536, durationMs: 842 }
[seed] chunk_indexed
```

用户提问时，API 终端会出现：

```text
[query-rewrite] request
[query-rewrite] success
[rag:vector] embedding_query
[rag:vector] query_embedding_ready
[rag:vector] search_completed
```

这些日志不会打印 API Key，也不会打印完整文档内容，只记录模型、维度、耗时、文本长度和结果数量。

## 查询 pgvector 数据

进入 Postgres：

```bash
docker exec -it rag-support-postgres psql -U postgres -d rag_support
```

查看文档：

```sql
SELECT id, title, status, tags
FROM "Document";
```

查看 chunk 和向量维度：

```sql
SELECT
  id,
  "documentId",
  section,
  vector_dims(embedding) AS dims,
  embedding IS NOT NULL AS has_embedding
FROM "DocumentChunk";
```

预览向量前缀：

```sql
SELECT
  id,
  substring(embedding::text, 1, 120) AS embedding_preview
FROM "DocumentChunk"
LIMIT 5;
```

## 评测路径

API 评测接口：

```text
GET  /evaluations
POST /evaluations
POST /evaluations/run
```

内置评测集覆盖：

- Pro 套餐成员数量问题，期望引用“价格与套餐”。
- Webhook 签名校验排查问题，期望引用“Webhook 集成”。
- HIPAA 本地私有化部署问题，期望拒答或升级，因为演示知识库没有支持该结论的内容。

从 UI 查看：`http://localhost:3000/evaluations`

完整验证命令：

```bash
pnpm lint
pnpm test
pnpm build
pnpm db:seed
pnpm dev
```

## 简历描述

构建智能客服 RAG 知识库问答平台，基于 Next.js、NestJS、PostgreSQL/pgvector、Redis/BullMQ 和 SSE 流式输出，实现异步文档索引、LLM Query Rewrite、metadata-filtered retrieval、rerank、引用来源回答、低置信度 Agent 工单升级和离线 RAG 评测。
