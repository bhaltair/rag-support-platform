import { Injectable } from "@nestjs/common";
import type { RetrievedChunk } from "@rag-support/shared";
import { type TicketDto, TicketsService } from "../tickets/tickets.service";

export interface DecisionInput {
  question: string;
  confidence: number;
  chunks: RetrievedChunk[];
  conversationId: string;
}

export type DecisionResult =
  | { needsEscalation: false }
  | { needsEscalation: true; ticket: TicketDto };

interface EscalationPlan {
  summary: string;
  category: string;
  priority: string;
}

const CONFIDENCE_THRESHOLD = 0.55;

@Injectable()
export class SupportAgentService {
  constructor(private readonly tickets: TicketsService) {}

  async handleAnswerDecision(input: DecisionInput): Promise<DecisionResult> {
    if (input.confidence >= CONFIDENCE_THRESHOLD && input.chunks.length > 0) {
      return { needsEscalation: false };
    }

    const plan = this.planEscalation(input);
    const ticket = await this.tickets.createTicket({
      conversationId: input.conversationId,
      question: input.question,
      summary: plan.summary,
      category: plan.category,
      priority: plan.priority,
      evidence: input.chunks
    });

    return { needsEscalation: true, ticket };
  }

  private planEscalation(input: DecisionInput): EscalationPlan {
    return {
      summary: `低置信度客服问题：${input.question}`,
      category: "unsupported-question",
      priority: "normal"
    };
  }
}
