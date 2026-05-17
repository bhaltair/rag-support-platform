import { Injectable } from "@nestjs/common";
import {
  buildQueryRewritePrompt,
  fallbackQueryRewrite,
  parseQueryRewriteJson,
  type QueryRewriteResult
} from "@rag-support/rag";

interface DeepSeekChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

@Injectable()
export class QueryRewriteService {
  // Query rewrite 是 RAG 的检索前置层：
  // 它不直接回答问题，只负责把用户原问题变成更适合检索的结构化请求。
  private readonly apiKey = process.env.DEEPSEEK_API_KEY;
  private readonly baseUrl = trimTrailingSlash(process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com");
  private readonly model = process.env.DEEPSEEK_REWRITE_MODEL ?? process.env.DEEPSEEK_MODEL ?? "deepseek-v4-flash";

  async rewrite(input: {
    question: string;
    history: string[];
    availableTags?: string[];
    signal?: AbortSignal;
  }): Promise<QueryRewriteResult> {
    if (!this.apiKey) {
      throw new Error("缺少 DEEPSEEK_API_KEY，无法执行 LLM query rewrite。");
    }

    const startedAt = Date.now();

    // Prompt 要求模型只返回 JSON，便于后端稳定解析 rewrittenQuery、intent 和 metadata filters。
    const prompt = buildQueryRewritePrompt({
      question: input.question,
      history: input.history,
      availableTags: input.availableTags ?? ["价格", "套餐", "Webhook", "集成", "安全", "数据保留"]
    });

    console.log("[query-rewrite] request", {
      model: this.model,
      questionLength: input.question.length,
      historyCount: input.history.length
    });

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          response_format: { type: "json_object" },
          stream: false
        }),
        signal: input.signal
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`DeepSeek query rewrite failed: ${response.status} ${detail}`.trim());
      }

      const payload = (await response.json()) as DeepSeekChatResponse;
      const raw = payload.choices?.[0]?.message?.content;
      if (!raw) {
        throw new Error("DeepSeek query rewrite returned empty content.");
      }

      // LLM 输出只作为候选结构化结果，仍然经过 parser 做字段兜底和置信度裁剪。
      const rewrite = parseQueryRewriteJson(input.question, raw);
      console.log("[query-rewrite] success", {
        source: rewrite.source,
        intent: rewrite.intent,
        rewrittenQuery: rewrite.rewrittenQuery,
        tags: rewrite.filters.tags,
        documentIds: rewrite.filters.documentIds,
        confidence: rewrite.confidence,
        durationMs: Date.now() - startedAt
      });

      return rewrite;
    } catch (error) {
      if (input.signal?.aborted) {
        throw error;
      }

      // DeepSeek 临时失败时不让整条聊天链路中断，退回原始问题继续检索，并在日志里暴露 fallback。
      const fallback = fallbackQueryRewrite(input.question);
      console.error("[query-rewrite] fallback", {
        message: error instanceof Error ? error.message : String(error),
        rewrittenQuery: fallback.rewrittenQuery,
        durationMs: Date.now() - startedAt
      });
      return fallback;
    }
  }
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}
