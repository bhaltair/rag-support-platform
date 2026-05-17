export interface QueryRewriteInput {
  question: string;
  history: string[];
  availableTags: string[];
}

export interface QueryRewriteResult {
  originalQuestion: string;
  rewrittenQuery: string;
  intent: string;
  filters: {
    tags: string[];
    documentIds: string[];
  };
  reasoning: string;
  confidence: number;
  source: "llm" | "fallback";
}

export function buildQueryRewritePrompt(input: QueryRewriteInput): string {
  // 这里产出的是“给 LLM 的检索改写提示词”，不是最终回答提示词。
  // 目标是让模型返回可解析 JSON：独立检索问题 + intent + metadata filters。
  return [
    "你是 RAG 检索前置的 query rewrite 模块。",
    "请把用户问题改写成可以独立检索的 standalone query，并从问题中抽取 metadata filters。",
    "只输出 JSON，不要输出 Markdown，不要解释。",
    "",
    "输出 JSON schema:",
    JSON.stringify({
      rewrittenQuery: "string",
      intent: "pricing | integration | security | retention | unsupported | general",
      filters: {
        tags: ["string"],
        documentIds: ["string"]
      },
      reasoning: "string",
      confidence: 0.0
    }),
    "",
    `可用 tags: ${input.availableTags.join(", ") || "无"}`,
    "",
    "最近历史:",
    input.history.length ? input.history.slice(-6).map((item, index) => `${index + 1}. ${item}`).join("\n") : "无",
    "",
    `当前问题: ${input.question}`
  ].join("\n");
}

export function parseQueryRewriteJson(question: string, raw: string): QueryRewriteResult {
  // LLM 偶尔会在 JSON 前后带解释文字，所以先抽取第一个 JSON object 再解析。
  const parsed = JSON.parse(extractJsonObject(raw)) as Partial<QueryRewriteResult>;
  const filters = parsed.filters ?? { tags: [], documentIds: [] };

  return normalizeRewriteResult(question, {
    originalQuestion: question,
    rewrittenQuery: parsed.rewrittenQuery,
    intent: parsed.intent,
    filters: {
      tags: Array.isArray(filters.tags) ? filters.tags : [],
      documentIds: Array.isArray(filters.documentIds) ? filters.documentIds : []
    },
    reasoning: parsed.reasoning,
    confidence: parsed.confidence,
    source: "llm"
  });
}

export function fallbackQueryRewrite(question: string): QueryRewriteResult {
  // 兜底只做空白归一化，保证 LLM rewrite 故障时检索链路仍然可运行。
  const normalized = question.trim().replace(/\s+/g, " ");

  return normalizeRewriteResult(question, {
    originalQuestion: question,
    rewrittenQuery: normalized,
    intent: "general",
    filters: { tags: [], documentIds: [] },
    reasoning: "LLM query rewrite failed; using normalized user question.",
    confidence: normalized ? 0.4 : 0,
    source: "fallback"
  });
}

function normalizeRewriteResult(
  question: string,
  result: Partial<QueryRewriteResult> & Pick<QueryRewriteResult, "source">
): QueryRewriteResult {
  const rewrittenQuery = (result.rewrittenQuery ?? "").trim() || question.trim();

  return {
    originalQuestion: question,
    rewrittenQuery,
    intent: (result.intent ?? "general").trim() || "general",
    filters: {
      tags: uniqueStrings(result.filters?.tags ?? []),
      documentIds: uniqueStrings(result.filters?.documentIds ?? [])
    },
    reasoning: (result.reasoning ?? "").trim() || "No reasoning returned.",
    confidence: clampConfidence(Number(result.confidence ?? 0)),
    source: result.source
  };
}

function extractJsonObject(raw: string): string {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Query rewrite response did not contain a JSON object.");
  }

  return raw.slice(start, end + 1);
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(1, value));
}
