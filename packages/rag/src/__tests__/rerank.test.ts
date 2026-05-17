import { describe, expect, it } from "vitest";
import { rerankChunks } from "../rerank";

describe("rerankChunks", () => {
  it("boosts chunks with title and keyword matches", () => {
    const chunks = rerankChunks("Pro \u5957\u9910 \u6210\u5458 \u6570\u91cf", [
      {
        id: "a",
        title: "Webhook",
        section: "\u7b7e\u540d",
        text: "\u7b7e\u540d\u5931\u8d25",
        score: 0.8
      },
      {
        id: "b",
        title: "Pricing",
        section: "Pro \u5957\u9910",
        text: "Pro \u5305\u542b 10 \u4e2a\u6210\u5458",
        score: 0.76
      }
    ]);

    expect(chunks[0].id).toBe("b");
    expect(chunks[0].rerankScore).toBeGreaterThan(chunks[1].rerankScore);
    expect(chunks[0].rerankReason).toContain("keywordHits=");
  });
});
