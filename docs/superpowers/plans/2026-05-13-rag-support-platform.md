# SaaS 客服智能知识库 RAG 平台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个可本地运行、可写进简历的 SaaS 客服 RAG 平台，覆盖文档索引、查询改写、向量检索、metadata filter、rerank、prompt 组装、LLM 生成、SSE 流式返回、引用展示和低置信度工单升级。

**Architecture:** 使用 TypeScript monorepo，包含 `apps/web` Next.js 前端、`apps/api` NestJS API、`apps/worker` 后台任务、`packages/rag` RAG 核心逻辑、`packages/shared` 共享类型。PostgreSQL + pgvector 存储业务数据和向量，Redis + BullMQ 处理异步索引。

**Tech Stack:** Next.js, NestJS, TypeScript, Prisma, PostgreSQL/pgvector, Redis, BullMQ, `@microsoft/fetch-event-source`, OpenAI-compatible provider with mock fallback, Vitest/Jest, Playwright.

---

## File Structure

- Create: `package.json` - root workspace scripts and package manager config.
- Create: `pnpm-workspace.yaml` - workspace package list.
- Create: `tsconfig.base.json` - shared TypeScript config.
- Create: `.env.example` - local environment template.
- Create: `docker-compose.yml` - PostgreSQL/pgvector and Redis.
- Create: `apps/api/` - NestJS API project.
- Create: `apps/web/` - Next.js frontend project.
- Create: `apps/worker/` - Node worker project.
- Create: `packages/shared/` - shared schemas and types.
- Create: `packages/rag/` - RAG pipeline and tests.
- Create: `infra/db/init.sql` - pgvector extension setup.
- Create: `seed/knowledge/` - seeded SaaS product docs.
- Create: `README.md` - setup, demo path, resume bullets.

---

### Task 1: 初始化 Monorepo 和基础配置

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: 创建 root package 配置**

```json
{
  "name": "rag-support-platform",
  "private": true,
  "packageManager": "pnpm@9.15.0",
  "scripts": {
    "dev": "pnpm --parallel dev",
    "dev:web": "pnpm --filter @rag-support/web dev",
    "dev:api": "pnpm --filter @rag-support/api start:dev",
    "dev:worker": "pnpm --filter @rag-support/worker dev",
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "lint": "pnpm -r lint",
    "db:generate": "pnpm --filter @rag-support/api prisma generate",
    "db:migrate": "pnpm --filter @rag-support/api prisma migrate dev",
    "db:seed": "pnpm --filter @rag-support/api seed"
  },
  "devDependencies": {
    "typescript": "^5.8.0"
  }
}
```

- [ ] **Step 2: 创建 workspace 配置**

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

- [ ] **Step 3: 创建 TypeScript 基础配置**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "baseUrl": ".",
    "paths": {
      "@rag-support/shared": ["packages/shared/src/index.ts"],
      "@rag-support/rag": ["packages/rag/src/index.ts"]
    }
  }
}
```

- [ ] **Step 4: 创建环境变量模板**

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/rag_support"
REDIS_URL="redis://localhost:6379"
OPENAI_API_KEY=""
AI_PROVIDER="mock"
NEXT_PUBLIC_API_BASE_URL="http://localhost:4000"
```

- [ ] **Step 5: 运行验证**

Run: `pnpm install`

Expected: workspace dependencies install without package resolution errors.

---

### Task 2: 添加 Docker 基础设施

**Files:**
- Create: `docker-compose.yml`
- Create: `infra/db/init.sql`

- [ ] **Step 1: 创建 pgvector 初始化脚本**

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

- [ ] **Step 2: 创建 Docker Compose**

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    container_name: rag-support-postgres
    environment:
      POSTGRES_DB: rag_support
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./infra/db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro

  redis:
    image: redis:7-alpine
    container_name: rag-support-redis
    ports:
      - "6379:6379"

volumes:
  postgres_data:
```

- [ ] **Step 3: 运行验证**

Run: `docker compose up -d`

Expected: PostgreSQL and Redis containers are healthy and ports `5432`, `6379` are available.

---

### Task 3: 建立共享类型包

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/src/index.ts`
- Create: `packages/shared/src/chat-events.ts`
- Create: `packages/shared/src/rag.ts`

- [ ] **Step 1: 创建 package 配置**

```json
{
  "name": "@rag-support/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "scripts": {
    "build": "tsc --noEmit",
    "test": "vitest run",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "zod": "^3.25.0"
  },
  "devDependencies": {
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 2: 定义 SSE 事件类型**

```ts
export type ChatStreamEvent =
  | { type: "retrieval.started"; payload: { messageId: string } }
  | { type: "retrieval.completed"; payload: { chunks: RetrievedChunk[] } }
  | { type: "answer.delta"; payload: { text: string } }
  | { type: "answer.completed"; payload: { answer: string } }
  | { type: "citations.completed"; payload: { citations: CitationDto[] } }
  | { type: "ticket.created"; payload: { ticketId: string; summary: string } }
  | { type: "error"; payload: { message: string; code: string } };
```

- [ ] **Step 3: 定义 RAG DTO**

```ts
export interface RetrievedChunk {
  id: string;
  documentId: string;
  title: string;
  section: string;
  text: string;
  score: number;
  rerankScore: number;
  rerankReason: string;
}

export interface CitationDto {
  chunkId: string;
  documentId: string;
  title: string;
  section: string;
  quote: string;
  score: number;
}
```

- [ ] **Step 4: 导出模块**

```ts
export * from "./chat-events";
export * from "./rag";
```

- [ ] **Step 5: 运行验证**

Run: `pnpm --filter @rag-support/shared test`

Expected: command exits successfully after package setup.

---

### Task 4: 实现 RAG 核心包

**Files:**
- Create: `packages/rag/package.json`
- Create: `packages/rag/src/index.ts`
- Create: `packages/rag/src/chunking.ts`
- Create: `packages/rag/src/query-rewrite.ts`
- Create: `packages/rag/src/rerank.ts`
- Create: `packages/rag/src/prompt.ts`
- Create: `packages/rag/src/citations.ts`
- Create: `packages/rag/src/__tests__/chunking.test.ts`
- Create: `packages/rag/src/__tests__/query-rewrite.test.ts`
- Create: `packages/rag/src/__tests__/rerank.test.ts`

- [ ] **Step 1: 先写 chunking 测试**

```ts
import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "../chunking";

describe("chunkMarkdown", () => {
  it("keeps heading metadata on chunks", () => {
    const chunks = chunkMarkdown("# Pricing\n\n## Pro\n\nPro includes 10 members.", {
      documentId: "doc_1",
      maxChars: 80,
      overlapChars: 10
    });

    expect(chunks[0]).toMatchObject({
      documentId: "doc_1",
      section: "Pricing > Pro"
    });
    expect(chunks[0].text).toContain("Pro includes 10 members.");
  });
});
```

- [ ] **Step 2: 实现 chunking**

```ts
export interface ChunkInput {
  documentId: string;
  maxChars: number;
  overlapChars: number;
}

export interface TextChunk {
  documentId: string;
  section: string;
  text: string;
  tokenEstimate: number;
}

export function chunkMarkdown(markdown: string, input: ChunkInput): TextChunk[] {
  const lines = markdown.split(/\r?\n/);
  const headings: string[] = [];
  const blocks: TextChunk[] = [];
  let buffer = "";

  for (const line of lines) {
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      headings[heading[1].length - 1] = heading[2].trim();
      headings.length = heading[1].length;
      continue;
    }
    buffer += `${line}\n`;
    if (buffer.length >= input.maxChars) {
      blocks.push(toChunk(buffer, headings, input.documentId));
      buffer = buffer.slice(Math.max(0, buffer.length - input.overlapChars));
    }
  }

  if (buffer.trim()) {
    blocks.push(toChunk(buffer, headings, input.documentId));
  }

  return blocks;
}

function toChunk(text: string, headings: string[], documentId: string): TextChunk {
  return {
    documentId,
    section: headings.filter(Boolean).join(" > ") || "Untitled",
    text: text.trim(),
    tokenEstimate: Math.ceil(text.length / 4)
  };
}
```

- [ ] **Step 3: 写 query rewrite 测试**

```ts
import { describe, expect, it } from "vitest";
import { rewriteQueryWithRules } from "../query-rewrite";

describe("rewriteQueryWithRules", () => {
  it("keeps clear questions unchanged", () => {
    const result = rewriteQueryWithRules("Pro 套餐包含多少个团队成员？", []);
    expect(result.rewrittenQuery).toBe("Pro 套餐包含多少个团队成员？");
  });

  it("rewrites webhook slang into searchable query", () => {
    const result = rewriteQueryWithRules("webhook 老是验签失败咋办", []);
    expect(result.rewrittenQuery).toContain("Webhook 签名验证失败");
  });
});
```

- [ ] **Step 4: 实现 query rewrite fallback**

```ts
export interface RewriteResult {
  originalQuestion: string;
  rewrittenQuery: string;
  reason: string;
  confidence: number;
}

export function rewriteQueryWithRules(question: string, history: string[]): RewriteResult {
  const normalized = question.trim();
  if (/webhook/i.test(normalized) && /验签|签名/.test(normalized)) {
    return {
      originalQuestion: question,
      rewrittenQuery: "Webhook 签名验证失败如何排查？",
      reason: "normalized webhook signature troubleshooting wording",
      confidence: 0.82
    };
  }

  if (/那\s*Pro\s*呢/.test(normalized)) {
    const previous = history.at(-1) ?? "";
    return {
      originalQuestion: question,
      rewrittenQuery: `${previous} Pro 套餐`,
      reason: "resolved follow-up question using previous turn",
      confidence: 0.7
    };
  }

  return {
    originalQuestion: question,
    rewrittenQuery: normalized,
    reason: "question already clear",
    confidence: 0.95
  };
}
```

- [ ] **Step 5: 写 rerank 测试**

```ts
import { describe, expect, it } from "vitest";
import { rerankChunks } from "../rerank";

describe("rerankChunks", () => {
  it("boosts chunks with title and keyword matches", () => {
    const chunks = rerankChunks("Pro 套餐成员数量", [
      { id: "a", title: "Webhook", section: "签名", text: "签名失败", score: 0.8 },
      { id: "b", title: "Pricing", section: "Pro 套餐", text: "Pro 包含 10 个成员", score: 0.76 }
    ]);

    expect(chunks[0].id).toBe("b");
    expect(chunks[0].rerankScore).toBeGreaterThan(chunks[1].rerankScore);
  });
});
```

- [ ] **Step 6: 实现轻量 rerank**

```ts
interface Candidate {
  id: string;
  title: string;
  section: string;
  text: string;
  score: number;
}

export function rerankChunks(query: string, chunks: Candidate[]) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return chunks
    .map((chunk) => {
      const haystack = `${chunk.title} ${chunk.section} ${chunk.text}`.toLowerCase();
      const keywordHits = terms.filter((term) => haystack.includes(term)).length;
      const titleBoost = terms.some((term) => chunk.section.toLowerCase().includes(term)) ? 0.12 : 0;
      const rerankScore = chunk.score + keywordHits * 0.03 + titleBoost;
      return {
        ...chunk,
        rerankScore,
        rerankReason: `keywordHits=${keywordHits};titleBoost=${titleBoost}`
      };
    })
    .sort((a, b) => b.rerankScore - a.rerankScore);
}
```

- [ ] **Step 7: 运行验证**

Run: `pnpm --filter @rag-support/rag test`

Expected: chunking, query rewrite, and rerank tests pass.

---

### Task 5: 创建 NestJS API 与 Prisma 数据模型

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/prisma/schema.prisma`
- Create: `apps/api/src/main.ts`
- Create: `apps/api/src/app.module.ts`
- Create: `apps/api/src/prisma/prisma.service.ts`

- [ ] **Step 1: 创建 Prisma schema**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Workspace {
  id        String     @id @default(cuid())
  name      String
  documents Document[]
  createdAt DateTime   @default(now())
}

model Document {
  id          String          @id @default(cuid())
  workspaceId String
  title       String
  type        String
  tags        String[]
  version     String
  status      String
  content     String
  chunks      DocumentChunk[]
  workspace   Workspace       @relation(fields: [workspaceId], references: [id])
  createdAt   DateTime        @default(now())
  updatedAt   DateTime        @updatedAt
}

model DocumentChunk {
  id          String   @id @default(cuid())
  documentId  String
  section     String
  text        String
  tokenEstimate Int
  embedding   Unsupported("vector(1536)")?
  document    Document @relation(fields: [documentId], references: [id])
  createdAt   DateTime @default(now())
}

model Conversation {
  id        String    @id @default(cuid())
  title     String
  messages  Message[]
  createdAt DateTime  @default(now())
}

model Message {
  id             String   @id @default(cuid())
  conversationId String
  role           String
  content        String
  metadata       Json?
  conversation   Conversation @relation(fields: [conversationId], references: [id])
  createdAt      DateTime @default(now())
}

model Ticket {
  id             String   @id @default(cuid())
  conversationId String
  question       String
  summary        String
  category       String
  priority       String
  status         String
  evidence       Json
  createdAt      DateTime @default(now())
}
```

- [ ] **Step 2: 创建 API bootstrap**

```ts
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:3000" });
  await app.listen(4000);
}

bootstrap();
```

- [ ] **Step 3: 运行迁移验证**

Run: `pnpm db:migrate`

Expected: Prisma creates database tables; pgvector column migration may require manual SQL if Prisma cannot create the vector type directly.

---

### Task 6: 实现文档 API 和索引任务入队

**Files:**
- Create: `apps/api/src/documents/documents.module.ts`
- Create: `apps/api/src/documents/documents.controller.ts`
- Create: `apps/api/src/documents/documents.service.ts`
- Create: `apps/api/src/queue/queue.module.ts`

- [ ] **Step 1: 写 documents service 测试**

```ts
describe("DocumentsService", () => {
  it("creates a queued document and enqueues indexing", async () => {
    const document = await service.createDocument({
      workspaceId: "ws_seed",
      title: "Pricing",
      type: "markdown",
      content: "# Pricing\n\nPro includes 10 members.",
      tags: ["pricing"],
      version: "2026.05"
    });

    expect(document.status).toBe("queued");
    expect(queue.add).toHaveBeenCalledWith("index-document", { documentId: document.id });
  });
});
```

- [ ] **Step 2: 实现创建文档逻辑**

```ts
async createDocument(input: CreateDocumentInput) {
  const document = await this.prisma.document.create({
    data: {
      workspaceId: input.workspaceId,
      title: input.title,
      type: input.type,
      content: input.content,
      tags: input.tags,
      version: input.version,
      status: "queued"
    }
  });

  await this.indexQueue.add("index-document", { documentId: document.id });
  return document;
}
```

- [ ] **Step 3: 暴露 API**

```ts
@Post()
create(@Body() body: CreateDocumentInput) {
  return this.documentsService.createDocument(body);
}

@Get()
list() {
  return this.documentsService.listDocuments();
}
```

- [ ] **Step 4: 运行验证**

Run: `pnpm --filter @rag-support/api test documents`

Expected: queued document test passes and queue add is called once.

---

### Task 7: 实现 Worker 文档索引

**Files:**
- Create: `apps/worker/package.json`
- Create: `apps/worker/src/index.ts`
- Create: `apps/worker/src/index-document.job.ts`
- Create: `apps/worker/src/providers/mock-embedding.provider.ts`

- [ ] **Step 1: 写 mock embedding provider**

```ts
export function mockEmbedding(text: string): number[] {
  const values = Array.from({ length: 1536 }, (_, index) => {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) || 0;
    return ((code + index) % 100) / 100;
  });
  return values;
}
```

- [ ] **Step 2: 实现 indexing job**

```ts
export async function indexDocument(documentId: string, deps: IndexDeps) {
  const document = await deps.prisma.document.update({
    where: { id: documentId },
    data: { status: "indexing" }
  });

  const chunks = chunkMarkdown(document.content, {
    documentId,
    maxChars: 1200,
    overlapChars: 160
  });

  await deps.prisma.documentChunk.deleteMany({ where: { documentId } });

  for (const chunk of chunks) {
    const embedding = await deps.embeddingProvider.embed(chunk.text);
    await deps.chunkRepository.createWithEmbedding(chunk, embedding);
  }

  await deps.prisma.document.update({
    where: { id: documentId },
    data: { status: "indexed" }
  });
}
```

- [ ] **Step 3: 运行验证**

Run: `pnpm dev:worker`

Expected: worker connects to Redis and can process `index-document` jobs.

---

### Task 8: 实现 Retrieval、metadata filter 和 Rerank API

**Files:**
- Create: `apps/api/src/rag/rag.module.ts`
- Create: `apps/api/src/rag/rag.service.ts`
- Create: `apps/api/src/rag/chunk.repository.ts`
- Test: `apps/api/src/rag/rag.service.spec.ts`

- [ ] **Step 1: 写 retrieval 测试**

```ts
it("filters disabled documents and returns reranked chunks", async () => {
  const result = await service.retrieve({
    workspaceId: "ws_seed",
    question: "Pro 套餐成员数量",
    rewrittenQuery: "Pro 套餐包含多少团队成员？",
    filters: { tags: ["pricing"] }
  });

  expect(result.chunks[0].section).toContain("Pro");
  expect(result.chunks.every((chunk) => chunk.rerankScore > 0)).toBe(true);
});
```

- [ ] **Step 2: 实现 retrieve 方法**

```ts
async retrieve(input: RetrieveInput) {
  const vectorCandidates = await this.chunkRepository.vectorSearch({
    workspaceId: input.workspaceId,
    query: input.rewrittenQuery,
    filters: input.filters,
    limit: 20
  });

  const keywordCandidates = await this.chunkRepository.keywordSearch({
    workspaceId: input.workspaceId,
    query: input.rewrittenQuery,
    filters: input.filters,
    limit: 10
  });

  const merged = dedupeById([...vectorCandidates, ...keywordCandidates]);
  return {
    chunks: rerankChunks(input.question, merged).slice(0, 6)
  };
}
```

- [ ] **Step 3: 运行验证**

Run: `pnpm --filter @rag-support/api test rag.service`

Expected: retrieval returns only enabled, filtered, reranked chunks.

---

### Task 9: 实现 Chat SSE 接口

**Files:**
- Create: `apps/api/src/chat/chat.module.ts`
- Create: `apps/api/src/chat/chat.controller.ts`
- Create: `apps/api/src/chat/chat.service.ts`
- Test: `apps/api/src/chat/chat.stream.spec.ts`

- [ ] **Step 1: 定义 SSE 写入 helper**

```ts
function writeSse(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}
```

- [ ] **Step 2: 实现 stream controller**

```ts
@Post("stream")
async stream(@Body() body: ChatRequestDto, @Res() res: Response, @Req() req: Request) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  req.on("close", () => {
    this.chatService.cancel(body.conversationId);
  });

  await this.chatService.streamAnswer(body, {
    emit: (event, payload) => writeSse(res, event, payload)
  });

  res.end();
}
```

- [ ] **Step 3: 实现事件顺序**

```ts
emitter.emit("retrieval.started", { messageId });
const rewrite = await this.queryRewrite.rewrite(input);
const retrieval = await this.rag.retrieve({ ...input, rewrittenQuery: rewrite.rewrittenQuery });
emitter.emit("retrieval.completed", { chunks: retrieval.chunks });

let answer = "";
for await (const delta of this.aiProvider.streamAnswer(prompt)) {
  answer += delta;
  emitter.emit("answer.delta", { text: delta });
}

emitter.emit("answer.completed", { answer });
emitter.emit("citations.completed", { citations });
```

- [ ] **Step 4: 运行验证**

Run: `pnpm --filter @rag-support/api test chat.stream`

Expected: test observes `retrieval.started`, at least one `answer.delta`, `answer.completed`, and `citations.completed` in order.

---

### Task 10: 实现受控 Agent 工单升级

**Files:**
- Create: `apps/api/src/agent/support-agent.service.ts`
- Create: `apps/api/src/tickets/tickets.module.ts`
- Create: `apps/api/src/tickets/tickets.controller.ts`
- Create: `apps/api/src/tickets/tickets.service.ts`
- Test: `apps/api/src/agent/support-agent.service.spec.ts`

- [ ] **Step 1: 写 unsupported question 测试**

```ts
it("creates a ticket when confidence is low", async () => {
  const result = await agent.handleAnswerDecision({
    question: "是否支持 HIPAA 本地私有化部署？",
    confidence: 0.21,
    chunks: [],
    conversationId: "conv_1"
  });

  expect(result.needsEscalation).toBe(true);
  expect(result.ticket.summary).toContain("HIPAA");
});
```

- [ ] **Step 2: 实现决策逻辑**

```ts
async handleAnswerDecision(input: DecisionInput) {
  if (input.confidence >= 0.55 && input.chunks.length > 0) {
    return { needsEscalation: false };
  }

  const plan = this.planEscalation(input);
  const ticket = await this.tickets.createTicket({
    conversationId: input.conversationId,
    question: input.question,
    summary: plan.summary,
    category: plan.category,
    priority: plan.priority,
    evidence: input.chunks
  });

  return { needsEscalation: true, ticket };
}
```

- [ ] **Step 3: 运行验证**

Run: `pnpm --filter @rag-support/api test support-agent`

Expected: low-confidence answers create a ticket; supported answers do not.

---

### Task 11: 创建 Next.js 前端与 SSE Chat UI

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/app/layout.tsx`
- Create: `apps/web/app/chat/page.tsx`
- Create: `apps/web/src/lib/chat-stream.ts`
- Create: `apps/web/src/components/chat/chat-panel.tsx`
- Create: `apps/web/src/components/chat/citation-panel.tsx`

- [ ] **Step 1: 安装前端 SSE SDK**

Run: `pnpm --filter @rag-support/web add @microsoft/fetch-event-source`

Expected: dependency is added to `apps/web/package.json`.

- [ ] **Step 2: 实现 chat stream client**

```ts
import { fetchEventSource } from "@microsoft/fetch-event-source";
import type { ChatStreamEvent } from "@rag-support/shared";

export function streamChat(input: {
  apiBaseUrl: string;
  conversationId: string;
  message: string;
  signal: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}) {
  return fetchEventSource(`${input.apiBaseUrl}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId: input.conversationId,
      message: input.message
    }),
    signal: input.signal,
    onmessage(message) {
      input.onEvent({
        type: message.event as ChatStreamEvent["type"],
        payload: JSON.parse(message.data)
      } as ChatStreamEvent);
    }
  });
}
```

- [ ] **Step 3: 实现 Chat UI 状态**

```tsx
const [draftAnswer, setDraftAnswer] = useState("");
const [citations, setCitations] = useState<CitationDto[]>([]);
const [isGenerating, setIsGenerating] = useState(false);
const abortRef = useRef<AbortController | null>(null);

async function sendMessage(message: string) {
  const controller = new AbortController();
  abortRef.current = controller;
  setIsGenerating(true);
  setDraftAnswer("");

  await streamChat({
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL!,
    conversationId,
    message,
    signal: controller.signal,
    onEvent(event) {
      if (event.type === "answer.delta") {
        setDraftAnswer((value) => value + event.payload.text);
      }
      if (event.type === "citations.completed") {
        setCitations(event.payload.citations);
      }
      if (event.type === "answer.completed" || event.type === "error") {
        setIsGenerating(false);
      }
    }
  });
}

function cancelGeneration() {
  abortRef.current?.abort();
  setIsGenerating(false);
}
```

- [ ] **Step 4: 运行验证**

Run: `pnpm dev:web`

Expected: `/chat` loads, user can send a message, see incremental answer text, and cancel generation.

---

### Task 12: 实现 Knowledge、Tickets、Evaluations 页面

**Files:**
- Create: `apps/web/app/knowledge/page.tsx`
- Create: `apps/web/app/tickets/page.tsx`
- Create: `apps/web/app/evaluations/page.tsx`
- Create: `apps/web/src/components/app-shell.tsx`

- [ ] **Step 1: 实现 App shell**

```tsx
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <aside className="fixed inset-y-0 left-0 w-64 border-r bg-white p-4">
        <h1 className="text-lg font-semibold">Support RAG</h1>
        <nav className="mt-6 grid gap-2 text-sm">
          <a href="/chat">Chat</a>
          <a href="/knowledge">Knowledge</a>
          <a href="/tickets">Tickets</a>
          <a href="/evaluations">Evaluations</a>
        </nav>
      </aside>
      <main className="ml-64 p-6">{children}</main>
    </div>
  );
}
```

- [ ] **Step 2: 实现 Knowledge 页面核心列表**

```tsx
export default async function KnowledgePage() {
  const documents = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/documents`).then((res) => res.json());
  return (
    <AppShell>
      <h2 className="text-xl font-semibold">Knowledge Base</h2>
      <div className="mt-4 grid gap-3">
        {documents.map((doc: any) => (
          <div key={doc.id} className="rounded-md border bg-white p-4">
            <div className="font-medium">{doc.title}</div>
            <div className="text-sm text-slate-500">{doc.status} · {doc.version}</div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
```

- [ ] **Step 3: 运行验证**

Run: `pnpm dev:web`

Expected: `/knowledge`, `/tickets`, and `/evaluations` render without layout overlap and call the API successfully.

---

### Task 13: 添加 Seed 数据与演示文档

**Files:**
- Create: `seed/knowledge/pricing.md`
- Create: `seed/knowledge/webhooks.md`
- Create: `seed/knowledge/data-retention.md`
- Create: `apps/api/src/seed.ts`

- [ ] **Step 1: 创建 pricing seed 文档**

```md
# Pricing and Plans

## Pro Plan

The Pro plan includes 10 team members, 50 projects, webhook integrations, and priority email support.

## Enterprise Plan

The Enterprise plan includes custom member limits, SSO, audit logs, and dedicated onboarding.
```

- [ ] **Step 2: 创建 webhooks seed 文档**

```md
# Webhooks

## Signature Verification

Webhook requests include an `X-Signature` header. If signature verification fails, check the endpoint secret, request body encoding, timestamp drift, and whether the raw body was modified before verification.
```

- [ ] **Step 3: 实现 seed 脚本**

```ts
async function main() {
  const workspace = await prisma.workspace.upsert({
    where: { id: "ws_seed" },
    update: {},
    create: { id: "ws_seed", name: "Seed SaaS Workspace" }
  });

  await seedDocument(workspace.id, "Pricing and Plans", "seed/knowledge/pricing.md", ["pricing"], "2026.05");
  await seedDocument(workspace.id, "Webhooks", "seed/knowledge/webhooks.md", ["webhooks"], "2026.05");
}
```

- [ ] **Step 4: 运行验证**

Run: `pnpm db:seed`

Expected: seed workspace and documents are created with `queued` or `indexed` status.

---

### Task 14: 添加 Evaluation API 和看板

**Files:**
- Create: `apps/api/src/evaluations/evaluations.module.ts`
- Create: `apps/api/src/evaluations/evaluations.controller.ts`
- Create: `apps/api/src/evaluations/evaluations.service.ts`
- Modify: `apps/web/app/evaluations/page.tsx`

- [ ] **Step 1: 定义评估用例**

```ts
const evaluationCases = [
  {
    id: "pro-members",
    question: "Pro 套餐包含多少个团队成员？",
    expectedDocumentTitle: "Pricing and Plans",
    shouldRefuse: false
  },
  {
    id: "hipaa-on-prem",
    question: "是否支持带 HIPAA 认证的本地私有化部署？",
    expectedDocumentTitle: null,
    shouldRefuse: true
  }
];
```

- [ ] **Step 2: 实现评估服务**

```ts
async runEvaluation() {
  const startedAt = Date.now();
  const results = [];

  for (const testCase of evaluationCases) {
    const answer = await this.chatService.answerOnce({
      conversationId: `eval_${testCase.id}`,
      message: testCase.question
    });

    results.push({
      caseId: testCase.id,
      passed: testCase.shouldRefuse ? answer.needsEscalation : answer.citations.some((citation) => citation.title === testCase.expectedDocumentTitle),
      latencyMs: Date.now() - startedAt,
      citations: answer.citations
    });
  }

  return summarizeEvaluation(results);
}
```

- [ ] **Step 3: 运行验证**

Run: `pnpm --filter @rag-support/api test evaluations`

Expected: supported question passes citation check and unsupported question passes refusal/escalation check.

---

### Task 15: 添加 E2E Smoke Test

**Files:**
- Create: `apps/web/tests/chat-smoke.spec.ts`
- Create: `apps/web/playwright.config.ts`

- [ ] **Step 1: 写 smoke test**

```ts
import { expect, test } from "@playwright/test";

test("supported and unsupported questions complete the demo path", async ({ page }) => {
  await page.goto("/chat");
  await page.getByPlaceholder("Ask a product question").fill("Pro 套餐包含多少个团队成员？");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("10 team members")).toBeVisible();
  await expect(page.getByText("Pricing and Plans")).toBeVisible();

  await page.getByPlaceholder("Ask a product question").fill("是否支持带 HIPAA 认证的本地私有化部署？");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("知识库中没有足够信息")).toBeVisible();
  await expect(page.getByText("Ticket")).toBeVisible();
});
```

- [ ] **Step 2: 运行验证**

Run: `pnpm --filter @rag-support/web test:e2e`

Expected: smoke test passes against local API and seeded data.

---

### Task 16: README、简历描述和最终验证

**Files:**
- Create: `README.md`

- [ ] **Step 1: 写 README 运行说明**

```md
# SaaS Customer Support RAG Platform

## Local Setup

1. Copy `.env.example` to `.env`.
2. Run `docker compose up -d`.
3. Run `pnpm install`.
4. Run `pnpm db:migrate`.
5. Run `pnpm db:seed`.
6. Run `pnpm dev`.

## Demo Path

1. Open `http://localhost:3000/chat`.
2. Ask `Pro 套餐包含多少个团队成员？`.
3. Confirm the answer streams in and cites `Pricing and Plans`.
4. Ask `是否支持带 HIPAA 认证的本地私有化部署？`.
5. Confirm the assistant refuses to invent an answer and creates a ticket.
6. Open `/tickets` and `/evaluations`.
```

- [ ] **Step 2: 写简历 bullet**

```md
Built a full-stack SaaS customer support RAG platform with Next.js, NestJS, PostgreSQL/pgvector, Redis/BullMQ, and SSE streaming, supporting asynchronous document indexing, query rewrite, metadata-filtered retrieval, rerank, citation-grounded answers, controlled Agent escalation, ticket generation, and offline RAG evaluation.
```

- [ ] **Step 3: 最终验证**

Run:

```bash
pnpm lint
pnpm test
pnpm build
pnpm db:seed
pnpm dev
```

Expected:

- TypeScript build succeeds.
- Unit and integration tests pass.
- Seed data loads.
- `/chat`, `/knowledge`, `/tickets`, `/evaluations` work locally.
- Supported demo question streams an answer with citations.
- Unsupported demo question creates a ticket.

---

## Self-Review

- Spec coverage: The plan covers monorepo setup, infrastructure, shared types, RAG pipeline, query rewrite, vector retrieval, metadata filter, rerank, prompt/citation flow, SSE streaming, Agent escalation, frontend pages, seed data, evaluation, E2E, and README.
- Placeholder scan: No unfinished placeholder markers are intentionally present.
- Type consistency: Event names match the spec: `retrieval.started`, `retrieval.completed`, `answer.delta`, `answer.completed`, `citations.completed`, `ticket.created`, `error`.
