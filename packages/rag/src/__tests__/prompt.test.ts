import { describe, expect, it } from "vitest";
import { buildRagPrompt } from "../prompt";

describe("buildRagPrompt", () => {
  it("assembles grounded context and question", () => {
    const prompt = buildRagPrompt({
      question: "How many Pro members?",
      chunks: [
        {
          id: "chunk_1",
          documentId: "doc_1",
          title: "Pricing",
          section: "Pro",
          text: "Pro includes 10 team members.",
          score: 0.8,
          rerankScore: 0.9,
          rerankReason: "keywordHits=2"
        }
      ]
    });

    expect(prompt).toContain("[chunk_1] Pricing / Pro");
    expect(prompt).toContain("Pro includes 10 team members.");
    expect(prompt).toContain("How many Pro members?");
  });
});
