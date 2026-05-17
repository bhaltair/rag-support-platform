import { describe, expect, it } from "vitest";
import { buildQueryRewritePrompt, fallbackQueryRewrite, parseQueryRewriteJson } from "../query-rewrite";

describe("query rewrite utilities", () => {
  it("builds an LLM prompt with history and available tags", () => {
    const prompt = buildQueryRewritePrompt({
      question: "那 Pro 呢？",
      history: ["Enterprise 套餐支持哪些功能？"],
      availableTags: ["价格", "套餐"]
    });

    expect(prompt).toContain("只输出 JSON");
    expect(prompt).toContain("Enterprise 套餐支持哪些功能？");
    expect(prompt).toContain("价格, 套餐");
  });

  it("parses structured LLM rewrite JSON", () => {
    const result = parseQueryRewriteJson(
      "那 Pro 呢？",
      JSON.stringify({
        rewrittenQuery: "Pro 套餐支持哪些功能？",
        intent: "pricing",
        filters: { tags: ["套餐"], documentIds: [] },
        reasoning: "短追问需要补全套餐主题",
        confidence: 0.88
      })
    );

    expect(result.source).toBe("llm");
    expect(result.rewrittenQuery).toBe("Pro 套餐支持哪些功能？");
    expect(result.filters.tags).toEqual(["套餐"]);
  });

  it("falls back to normalized user question", () => {
    const result = fallbackQueryRewrite("  webhook   签名失败怎么办  ");

    expect(result.source).toBe("fallback");
    expect(result.rewrittenQuery).toBe("webhook 签名失败怎么办");
    expect(result.confidence).toBeLessThan(0.5);
  });
});
