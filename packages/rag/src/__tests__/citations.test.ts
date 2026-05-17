import { describe, expect, it } from "vitest";
import { buildCitations } from "../citations";

describe("buildCitations", () => {
  it("deduplicates chunks and creates compact citation quotes", () => {
    const citations = buildCitations([
      {
        id: "chunk_1",
        documentId: "doc_1",
        title: "Pricing",
        section: "Pro",
        text: "Pro includes 10 team members and priority support.",
        score: 0.8,
        rerankScore: 0.92,
        rerankReason: "keywordHits=3"
      },
      {
        id: "chunk_1",
        documentId: "doc_1",
        title: "Pricing",
        section: "Pro",
        text: "Duplicate text",
        score: 0.8,
        rerankScore: 0.92,
        rerankReason: "keywordHits=3"
      }
    ]);

    expect(citations).toHaveLength(1);
    expect(citations[0]).toMatchObject({
      chunkId: "chunk_1",
      documentId: "doc_1",
      title: "Pricing",
      section: "Pro",
      score: 0.92
    });
    expect(citations[0].quote).toContain("10 team members");
  });
});
