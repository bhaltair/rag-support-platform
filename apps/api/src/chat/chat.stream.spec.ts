/// <reference types="jest" />

import type { RagService } from "../rag/rag.service";
import { ChatService, type AiStreamingProvider } from "./chat.service";
import type { QueryRewriteService } from "./query-rewrite.service";

describe("ChatService streamAnswer", () => {
  it("emits retrieval, answer, and citations events in order", async () => {
    const ragService: Pick<RagService, "retrieve"> = {
      retrieve: jest.fn().mockResolvedValue({
        chunks: [
          {
            id: "chunk_pro",
            documentId: "doc_pricing",
            title: "Pricing and Plans",
            section: "Pro Plan",
            text: "The Pro plan includes 10 team members.",
            score: 0.78,
            rerankScore: 0.91,
            rerankReason: "keywordHits=3"
          }
        ]
      })
    };
    const aiProvider: AiStreamingProvider = {
      async *streamAnswer() {
        yield "The Pro plan ";
        yield "includes 10 team members.";
      }
    };
    const queryRewriteService: Pick<QueryRewriteService, "rewrite"> = {
      rewrite: jest.fn().mockResolvedValue({
        originalQuestion: "How many team members are included in the Pro plan?",
        rewrittenQuery: "Pro plan team member limit",
        intent: "pricing",
        filters: { tags: ["plans"], documentIds: [] },
        reasoning: "rewritten by LLM",
        confidence: 0.9,
        source: "llm"
      })
    };
    const service = new ChatService(ragService as RagService, queryRewriteService as QueryRewriteService, aiProvider);
    const events: Array<{ event: string; payload: unknown }> = [];

    await service.streamAnswer(
      {
        conversationId: "conv_1",
        message: "How many team members are included in the Pro plan?",
        workspaceId: "ws_seed",
        filters: { tags: ["pricing"] }
      },
      {
        emit: (event, payload) => events.push({ event, payload })
      }
    );

    expect(events.map((item) => item.event)).toEqual([
      "retrieval.started",
      "retrieval.completed",
      "answer.delta",
      "answer.delta",
      "answer.completed",
      "citations.completed"
    ]);
    expect(events[0].payload).toMatchObject({ messageId: expect.stringMatching(/^msg_/) });
    expect(ragService.retrieve).toHaveBeenCalledWith({
      workspaceId: "ws_seed",
      question: "How many team members are included in the Pro plan?",
      rewrittenQuery: "Pro plan team member limit",
      filters: { tags: ["pricing", "plans"] }
    });
    expect(events[4].payload).toEqual({
      answer: "The Pro plan includes 10 team members."
    });
    expect(events[5].payload).toMatchObject({
      citations: [
        {
          chunkId: "chunk_pro",
          documentId: "doc_pricing",
          title: "Pricing and Plans",
          section: "Pro Plan",
          score: 0.91
        }
      ]
    });
  });

  it("cancels a conversation without completing the answer", async () => {
    const ragService: Pick<RagService, "retrieve"> = {
      retrieve: jest.fn().mockResolvedValue({ chunks: [] })
    };
    const aiProvider: AiStreamingProvider = {
      async *streamAnswer() {
        yield "first ";
        yield "second";
      }
    };
    const queryRewriteService: Pick<QueryRewriteService, "rewrite"> = {
      rewrite: jest.fn().mockResolvedValue({
        originalQuestion: "Question?",
        rewrittenQuery: "Question?",
        intent: "general",
        filters: { tags: [], documentIds: [] },
        reasoning: "rewritten by LLM",
        confidence: 0.9,
        source: "llm"
      })
    };
    const service = new ChatService(ragService as RagService, queryRewriteService as QueryRewriteService, aiProvider);
    const events: Array<{ event: string; payload: unknown }> = [];

    await service.streamAnswer(
      { conversationId: "conv_cancel", message: "Question?" },
      {
        emit: (event, payload) => {
          events.push({ event, payload });
          if (event === "answer.delta") {
            service.cancel("conv_cancel");
          }
        }
      }
    );

    expect(events.map((item) => item.event)).toEqual([
      "retrieval.started",
      "retrieval.completed",
      "answer.delta"
    ]);
  });
});
