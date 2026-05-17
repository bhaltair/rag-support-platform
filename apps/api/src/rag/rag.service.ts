import { Injectable } from "@nestjs/common";
import { rerankChunks } from "@rag-support/rag";
import type { RetrievedChunk } from "@rag-support/shared";
import { ChunkRepository, type ChunkCandidate, type RetrieveFilters } from "./chunk.repository";

export interface RetrieveInput {
  workspaceId: string;
  question: string;
  rewrittenQuery: string;
  filters?: RetrieveFilters;
}

export interface RetrieveResult {
  chunks: RetrievedChunk[];
}

type RerankedCandidate = ChunkCandidate & {
  rerankScore: number;
  rerankReason: string;
};

@Injectable()
export class RagService {
  constructor(private readonly chunkRepository: ChunkRepository) {}

  async retrieve(input: RetrieveInput): Promise<RetrieveResult> {
    const vectorCandidates = await this.chunkRepository.vectorSearch({
      workspaceId: input.workspaceId,
      query: input.rewrittenQuery,
      filters: input.filters,
      limit: 20
    });

    const keywordCandidates = await this.chunkRepository.keywordSearch({
      workspaceId: input.workspaceId,
      query: input.rewrittenQuery,
      filters: input.filters,
      limit: 10
    });

    const merged = dedupeById([...vectorCandidates, ...keywordCandidates]);
    const chunks = (rerankChunks(input.question, merged) as RerankedCandidate[])
      .filter(isRelevantChunk)
      .slice(0, 6)
      .map((chunk) => ({
        id: chunk.id,
        documentId: chunk.documentId,
        title: chunk.title,
        section: chunk.section,
        text: chunk.text,
        score: chunk.score,
        rerankScore: chunk.rerankScore,
        rerankReason: chunk.rerankReason
      }));

    return { chunks };
  }
}

function isRelevantChunk(chunk: RerankedCandidate): boolean {
  const keywordHits = keywordHitCount(chunk.rerankReason);
  return keywordHits > 0 || chunk.rerankScore >= 0.72;
}

function keywordHitCount(reason: string): number {
  return Number(/keywordHits=([^;]+)/.exec(reason)?.[1] ?? 0);
}

function dedupeById(chunks: ChunkCandidate[]): ChunkCandidate[] {
  const byId = new Map<string, ChunkCandidate>();

  for (const chunk of chunks) {
    const existing = byId.get(chunk.id);
    if (!existing || chunk.score > existing.score) {
      byId.set(chunk.id, chunk);
    }
  }

  return Array.from(byId.values());
}
