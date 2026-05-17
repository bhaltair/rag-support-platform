/// <reference types="jest" />

import { SupportAgentService } from "./support-agent.service";
import type { TicketsService } from "../tickets/tickets.service";

describe("SupportAgentService", () => {
  it("creates a ticket when confidence is low", async () => {
    const ticketsService: Pick<TicketsService, "createTicket"> = {
      createTicket: jest.fn().mockImplementation(async (input) => ({
        id: "ticket_1",
        status: "open",
        ...input
      }))
    };
    const agent = new SupportAgentService(ticketsService as TicketsService);

    const result = await agent.handleAnswerDecision({
      question: "Does the product support HIPAA on-prem private deployment?",
      confidence: 0.21,
      chunks: [],
      conversationId: "conv_1"
    });

    expect(result.needsEscalation).toBe(true);
    if (!result.needsEscalation) {
      throw new Error("Expected low-confidence decision to create a ticket");
    }
    expect(result.ticket.summary).toContain("HIPAA");
    expect(ticketsService.createTicket).toHaveBeenCalledWith({
      conversationId: "conv_1",
      question: "Does the product support HIPAA on-prem private deployment?",
      summary: expect.stringContaining("HIPAA"),
      category: "unsupported-question",
      priority: "normal",
      evidence: []
    });
  });

  it("does not create a ticket when confidence is sufficient", async () => {
    const ticketsService: Pick<TicketsService, "createTicket"> = {
      createTicket: jest.fn()
    };
    const agent = new SupportAgentService(ticketsService as TicketsService);

    const result = await agent.handleAnswerDecision({
      question: "How many seats are in Pro?",
      confidence: 0.72,
      chunks: [
        {
          id: "chunk_1",
          documentId: "doc_1",
          title: "Pricing",
          section: "Pro",
          text: "Pro includes 10 team members.",
          score: 0.7,
          rerankScore: 0.72,
          rerankReason: "keywordHits=2"
        }
      ],
      conversationId: "conv_1"
    });

    expect(result).toEqual({ needsEscalation: false });
    expect(ticketsService.createTicket).not.toHaveBeenCalled();
  });
});
