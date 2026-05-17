import type { CitationDto, RetrievedChunk } from "./rag";

export type ChatStreamEvent =
  | { type: "retrieval.started"; payload: { messageId: string } }
  | { type: "retrieval.completed"; payload: { chunks: RetrievedChunk[] } }
  | { type: "answer.delta"; payload: { text: string } }
  | { type: "answer.completed"; payload: { answer: string } }
  | { type: "citations.completed"; payload: { citations: CitationDto[] } }
  | { type: "ticket.created"; payload: { ticketId: string; summary: string } }
  | { type: "error"; payload: { message: string; code: string } };
