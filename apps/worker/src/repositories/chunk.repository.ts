import type { TextChunk } from "@rag-support/rag";

export interface ChunkRepository {
  createWithEmbedding(chunk: TextChunk, embedding: number[]): Promise<void>;
}

interface DocumentChunkDelegate {
  create(input: {
    data: {
      documentId: string;
      section: string;
      text: string;
      tokenEstimate: number;
    };
  }): Promise<{ id: string }>;
}

export interface PrismaChunkRepositoryClient {
  documentChunk: DocumentChunkDelegate;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

export class PrismaChunkRepository implements ChunkRepository {
  constructor(private readonly prisma: PrismaChunkRepositoryClient) {}

  async createWithEmbedding(chunk: TextChunk, embedding: number[]): Promise<void> {
    const created = await this.prisma.documentChunk.create({
      data: {
        documentId: chunk.documentId,
        section: chunk.section,
        text: chunk.text,
        tokenEstimate: chunk.tokenEstimate
      }
    });

    await this.prisma.$executeRawUnsafe(
      'UPDATE "DocumentChunk" SET embedding = $1::vector WHERE id = $2',
      `[${embedding.join(",")}]`,
      created.id
    );
  }
}
