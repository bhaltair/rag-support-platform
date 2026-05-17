import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { RetrievedChunk } from "@rag-support/shared";
import { PrismaService } from "../prisma/prisma.service";

export interface CreateTicketInput {
  conversationId: string;
  question: string;
  summary: string;
  category: string;
  priority: string;
  evidence: RetrievedChunk[];
}

export interface TicketDto {
  id: string;
  conversationId: string;
  question: string;
  summary: string;
  category: string;
  priority: string;
  status: string;
  evidence: unknown;
  createdAt?: Date;
}

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}

  createTicket(input: CreateTicketInput): Promise<TicketDto> {
    return this.prisma.ticket.create({
      data: {
        conversationId: input.conversationId,
        question: input.question,
        summary: input.summary,
        category: input.category,
        priority: input.priority,
        status: "open",
        evidence: input.evidence as unknown as Prisma.InputJsonValue
      }
    });
  }

  listTickets(): Promise<TicketDto[]> {
    return this.prisma.ticket.findMany({
      orderBy: { createdAt: "desc" }
    });
  }
}
