/// <reference types="jest" />

import type { ChunkRepository } from "./chunk.repository";
import { RagService } from "./rag.service";

describe("RagService", () => {
  it("requests filtered candidates and returns reranked chunks", async () => {
    const repository: Pick<ChunkRepository, "vectorSearch" | "keywordSearch"> = {
      vectorSearch: jest.fn().mockResolvedValue([
        {
          id: "chunk_pro",
          documentId: "doc_pricing",
          title: "Pricing and Plans",
          section: "Pro Plan",
          text: "The Pro plan includes 10 team members.",
          score: 0.78
        }
      ]),
      keywordSearch: jest.fn().mockResolvedValue([
        {
          id: "chunk_pro",
          documentId: "doc_pricing",
          title: "Pricing and Plans",
          section: "Pro Plan",
          text: "The Pro plan includes 10 team members.",
          score: 0.7
        },
        {
          id: "chunk_webhook",
          documentId: "doc_webhooks",
          title: "Webhooks",
          section: "Signature Verification",
          text: "Check endpoint secrets when webhook signatures fail.",
          score: 0.64
        }
      ])
    };
    const service = new RagService(repository as unknown as ChunkRepository);

    const result = await service.retrieve({
      workspaceId: "ws_seed",
      question: "Pro plan member count",
      rewrittenQuery: "How many team members are included in the Pro plan?",
      filters: { tags: ["pricing"] }
    });

    expect(repository.vectorSearch).toHaveBeenCalledWith({
      workspaceId: "ws_seed",
      query: "How many team members are included in the Pro plan?",
      filters: { tags: ["pricing"] },
      limit: 20
    });
    expect(repository.keywordSearch).toHaveBeenCalledWith({
      workspaceId: "ws_seed",
      query: "How many team members are included in the Pro plan?",
      filters: { tags: ["pricing"] },
      limit: 10
    });
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0].section).toContain("Pro");
    expect(result.chunks.every((chunk) => chunk.rerankScore > 0)).toBe(true);
    expect(result.chunks.filter((chunk) => chunk.id === "chunk_pro")).toHaveLength(1);
  });

  it("returns only the six strongest reranked chunks", async () => {
    const candidates = Array.from({ length: 8 }, (_, index) => ({
      id: `chunk_${index}`,
      documentId: `doc_${index}`,
      title: index === 7 ? "Pricing" : "General",
      section: index === 7 ? "Pro Plan" : "Overview",
      text: index === 7 ? "Pro plan team members" : `General content ${index}`,
      score: 0.4 + index / 100
    }));
    const repository: Pick<ChunkRepository, "vectorSearch" | "keywordSearch"> = {
      vectorSearch: jest.fn().mockResolvedValue(candidates),
      keywordSearch: jest.fn().mockResolvedValue([])
    };
    const service = new RagService(repository as unknown as ChunkRepository);

    const result = await service.retrieve({
      workspaceId: "ws_seed",
      question: "Pro plan team members",
      rewrittenQuery: "Pro plan team members",
      filters: {}
    });

    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0].id).toBe("chunk_7");
  });

  it("filters weak unrelated chunks so escalation can happen", async () => {
    const repository: Pick<ChunkRepository, "vectorSearch" | "keywordSearch"> = {
      vectorSearch: jest.fn().mockResolvedValue([
        {
          id: "chunk_retention",
          documentId: "doc_data_retention",
          title: "数据保留",
          section: "默认保留策略",
          text: "客服会话默认保留 180 天。",
          score: 0.41
        }
      ]),
      keywordSearch: jest.fn().mockResolvedValue([])
    };
    const service = new RagService(repository as unknown as ChunkRepository);

    const result = await service.retrieve({
      workspaceId: "ws_seed",
      question: "你们是否支持 HIPAA 认证的本地私有化部署？",
      rewrittenQuery: "你们是否支持 HIPAA 认证的本地私有化部署？",
      filters: {}
    });

    expect(result.chunks).toHaveLength(0);
  });
});
