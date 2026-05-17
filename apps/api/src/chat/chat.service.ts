import { Inject, Injectable, Optional } from "@nestjs/common";
import { buildCitations, buildRagPrompt } from "@rag-support/rag";
import type { ChatStreamEvent, CitationDto, RetrievedChunk } from "@rag-support/shared";
import { randomUUID } from "crypto";
import { SupportAgentService } from "../agent/support-agent.service";
import { RagService } from "../rag/rag.service";
import type { RetrieveFilters } from "../rag/chunk.repository";
import { QueryRewriteService } from "./query-rewrite.service";

export const AI_STREAMING_PROVIDER = Symbol("AI_STREAMING_PROVIDER");

export interface ChatRequestDto {
  conversationId: string;
  message: string;
  workspaceId?: string;
  filters?: RetrieveFilters;
  history?: string[];
}

export interface ChatStreamEmitter {
  emit<TEvent extends ChatStreamEvent["type"]>(
    event: TEvent,
    payload: Extract<ChatStreamEvent, { type: TEvent }>["payload"]
  ): void;
}

export interface AiStreamingProvider {
  streamAnswer(prompt: string, options?: { signal?: AbortSignal }): AsyncIterable<string>;
}

export interface AnswerOnceResult {
  answer: string;
  citations: CitationDto[];
  chunks: RetrievedChunk[];
  needsEscalation: boolean;
  ticket?: { id: string; summary: string };
}

@Injectable()
export class ChatService {
  // 聊天主编排服务：把一次用户提问串成完整 RAG 流程。
  // 顺序是：LLM query rewrite -> 检索/rerank -> prompt 组装 -> LLM 流式生成 -> 引用/工单事件。
  private readonly cancellations = new Map<string, AbortController>();

  constructor(
    private readonly ragService: RagService,
    private readonly queryRewriteService: QueryRewriteService,
    @Inject(AI_STREAMING_PROVIDER)
    private readonly aiProvider: AiStreamingProvider,
    @Optional()
    private readonly supportAgent?: SupportAgentService
  ) {}

  async streamAnswer(input: ChatRequestDto, emitter: ChatStreamEmitter): Promise<void> {
    const controller = new AbortController();
    this.cancellations.set(input.conversationId, controller);

    try {
      const messageId = `msg_${randomUUID()}`;
      emitter.emit("retrieval.started", { messageId });

      // 1. 检索前置：用 LLM 把追问/口语问题改写成独立查询，并抽取 metadata filters。
      const rewrite = await this.queryRewriteService.rewrite({
        question: input.message,
        history: input.history ?? [],
        signal: controller.signal
      });

      // 2. 检索阶段：用改写后的 query 做向量检索和关键词召回，再由 RagService 做 rerank。
      const retrieval = await this.ragService.retrieve({
        workspaceId: input.workspaceId ?? "ws_seed",
        question: input.message,
        rewrittenQuery: rewrite.rewrittenQuery,
        filters: mergeRetrieveFilters(input.filters, rewrite.filters)
      });

      if (controller.signal.aborted) {
        return;
      }

      emitter.emit("retrieval.completed", { chunks: retrieval.chunks });

      // 3. 生成阶段：把检索片段组装成 grounded prompt，再把 DeepSeek 的 token 增量转成 SSE。
      const prompt = buildRagPrompt({
        question: input.message,
        chunks: retrieval.chunks
      });
      let answer = "";

      for await (const delta of this.aiProvider.streamAnswer(prompt, { signal: controller.signal })) {
        if (controller.signal.aborted) {
          return;
        }

        answer += delta;
        emitter.emit("answer.delta", { text: delta });

        if (controller.signal.aborted) {
          return;
        }
      }

      // 4. 收尾阶段：先把最终答案和引用发给前端，再根据置信度决定是否创建工单。
      const citations = buildCitations(retrieval.chunks);
      emitter.emit("answer.completed", { answer });
      emitter.emit("citations.completed", { citations });

      const decision = await this.supportAgent?.handleAnswerDecision({
        question: input.message,
        confidence: confidenceFromChunks(retrieval.chunks),
        chunks: retrieval.chunks,
        conversationId: input.conversationId
      });

      if (decision?.needsEscalation) {
        emitter.emit("ticket.created", {
          ticketId: decision.ticket.id,
          summary: decision.ticket.summary
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        emitter.emit("error", {
          message: error instanceof Error ? error.message : "未知聊天流错误",
          code: "CHAT_STREAM_FAILED"
        });
      }
    } finally {
      this.cancellations.delete(input.conversationId);
    }
  }

  async answerOnce(input: ChatRequestDto): Promise<AnswerOnceResult> {
    const chunks: RetrievedChunk[][] = [];
    let answer = "";
    let citations: CitationDto[] = [];
    let ticket: { id: string; summary: string } | undefined;

    await this.streamAnswer(input, {
      emit: (event, payload) => {
        const streamEvent = { type: event, payload } as ChatStreamEvent;

        if (streamEvent.type === "retrieval.completed") {
          chunks.push(streamEvent.payload.chunks);
        }
        if (streamEvent.type === "answer.completed") {
          answer = streamEvent.payload.answer;
        }
        if (streamEvent.type === "citations.completed") {
          citations = streamEvent.payload.citations;
        }
        if (streamEvent.type === "ticket.created") {
          ticket = {
            id: streamEvent.payload.ticketId,
            summary: streamEvent.payload.summary
          };
        }
      }
    });

    return {
      answer,
      citations,
      chunks: chunks.at(-1) ?? [],
      needsEscalation: Boolean(ticket),
      ticket
    };
  }

  cancel(conversationId: string): void {
    this.cancellations.get(conversationId)?.abort();
  }
}

function confidenceFromChunks(chunks: RetrievedChunk[]): number {
  return chunks.reduce((confidence, chunk) => Math.max(confidence, chunk.rerankScore), 0);
}

function mergeRetrieveFilters(
  explicitFilters: RetrieveFilters | undefined,
  rewriteFilters: RetrieveFilters | undefined
): RetrieveFilters | undefined {
  // 显式 filters 来自前端/调用方，rewrite filters 来自 LLM；这里取并集，避免覆盖用户选择。
  const tags = [...(explicitFilters?.tags ?? []), ...(rewriteFilters?.tags ?? [])];
  const documentIds = [...(explicitFilters?.documentIds ?? []), ...(rewriteFilters?.documentIds ?? [])];

  return {
    ...(tags.length ? { tags: Array.from(new Set(tags)) } : {}),
    ...(documentIds.length ? { documentIds: Array.from(new Set(documentIds)) } : {})
  };
}
