export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
}

export interface OpenAiCompatibleEmbeddingConfig {
  apiKey?: string;
  baseUrl: string;
  model: string;
  dimensions: number;
  logger?: EmbeddingLogger;
}

export interface EmbeddingLogger {
  info(message: string, metadata?: Record<string, unknown>): void;
  error(message: string, metadata?: Record<string, unknown>): void;
}

interface EmbeddingResponse {
  data?: Array<{ embedding?: number[] }>;
}

export class OpenAiCompatibleEmbeddingProvider implements EmbeddingProvider {
  constructor(private readonly config: OpenAiCompatibleEmbeddingConfig) {}

  async embed(text: string): Promise<number[]> {
    // 统一封装 OpenAI-compatible embeddings 接口；文档索引和查询检索都走这里。
    // 这样可以保证写入库里的向量和查询向量来自同一个模型、同一维度。
    if (!this.config.apiKey) {
      throw new Error("缺少 EMBEDDING_API_KEY，请在 .env 中配置真实 embedding 服务。");
    }

    const startedAt = Date.now();
    this.config.logger?.info("[embedding] request", {
      provider: providerName(this.config.baseUrl),
      model: this.config.model,
      textLength: text.length,
      expectedDimensions: this.config.dimensions
    });

    const response = await fetch(`${trimTrailingSlash(this.config.baseUrl)}/embeddings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        input: text,
        model: this.config.model,
        dimensions: this.config.dimensions
      })
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      this.config.logger?.error("[embedding] failed", {
        status: response.status,
        durationMs: Date.now() - startedAt,
        detail: truncate(detail, 300)
      });
      throw new Error(`Embedding API 请求失败：${response.status} ${detail}`.trim());
    }

    const payload = (await response.json()) as EmbeddingResponse;
    const embedding = payload.data?.[0]?.embedding;
    if (!embedding?.length) {
      this.config.logger?.error("[embedding] empty_response", {
        durationMs: Date.now() - startedAt
      });
      throw new Error("Embedding API 没有返回向量。");
    }

    if (embedding.length !== this.config.dimensions) {
      this.config.logger?.error("[embedding] dimension_mismatch", {
        expectedDimensions: this.config.dimensions,
        actualDimensions: embedding.length,
        durationMs: Date.now() - startedAt
      });
      throw new Error(`Embedding 维度不匹配：期望 ${this.config.dimensions}，实际 ${embedding.length}。`);
    }

    this.config.logger?.info("[embedding] success", {
      model: this.config.model,
      dimensions: embedding.length,
      durationMs: Date.now() - startedAt
    });

    return embedding;
  }
}

export function embeddingConfigFromEnv(
  env: Record<string, string | undefined>,
  logger?: EmbeddingLogger
): OpenAiCompatibleEmbeddingConfig {
  return {
    apiKey: env.EMBEDDING_API_KEY ?? env.OPENAI_API_KEY,
    baseUrl: env.EMBEDDING_BASE_URL ?? "https://api.openai.com/v1",
    model: env.EMBEDDING_MODEL ?? "text-embedding-3-small",
    dimensions: Number(env.EMBEDDING_DIMENSIONS ?? 1536),
    logger
  };
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function providerName(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
}
