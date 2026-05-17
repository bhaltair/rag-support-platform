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

  it("splits long text with overlap and token estimates", () => {
    const chunks = chunkMarkdown("# Guide\n\n" + "A".repeat(60) + "\n" + "B".repeat(60), {
      documentId: "doc_2",
      maxChars: 70,
      overlapChars: 8
    });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].tokenEstimate).toBeGreaterThan(0);
    expect(chunks[1].text.startsWith(chunks[0].text.slice(-8))).toBe(true);
  });
});
