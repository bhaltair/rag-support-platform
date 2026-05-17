import { createRequire } from "node:module";
import type { EmbeddingProvider } from "@rag-support/rag";
import type { ChunkRepository } from "./repositories/chunk.repository";

const require = createRequire(import.meta.url);
const { chunkMarkdown } = require("@rag-support/rag") as typeof import("@rag-support/rag");

export interface IndexDocumentDeps {
  prisma: {
    document: {
      update(input: {
        where: { id: string };
        data: { status: "indexing" | "indexed" | "failed" };
      }): Promise<{ id: string; content: string }>;
    };
    documentChunk: {
      deleteMany(input: { where: { documentId: string } }): Promise<unknown>;
    };
  };
  embeddingProvider: EmbeddingProvider;
  chunkRepository: ChunkRepository;
}

export async function indexDocument(documentId: string, deps: IndexDocumentDeps): Promise<void> {
  try {
    // 文档索引任务是异步执行的：API 只负责入库和入队，worker 负责切 chunk、生成向量、写入 pgvector。
    console.log("[worker:index] start", { documentId });
    const document = await deps.prisma.document.update({
      where: { id: documentId },
      data: { status: "indexing" }
    });

    // 按 Markdown 标题切分，section 会保存为元数据，后续引用来源可以展示具体章节。
    const chunks = chunkMarkdown(document.content, {
      documentId,
      maxChars: 1200,
      overlapChars: 160
    });
    console.log("[worker:index] chunks_created", {
      documentId,
      chunkCount: chunks.length,
      contentLength: document.content.length
    });

    // 重新索引时先删除旧 chunk，避免同一篇文档多版本内容混在检索结果里。
    await deps.prisma.documentChunk.deleteMany({ where: { documentId } });

    for (const [index, chunk] of chunks.entries()) {
      console.log("[worker:index] embedding_chunk", {
        documentId,
        chunkIndex: index + 1,
        section: chunk.section,
        textLength: chunk.text.length
      });
      // 每个 chunk 调用真实 embedding 服务，返回的向量会写到 DocumentChunk.embedding。
      const embedding = await deps.embeddingProvider.embed(chunk.text);
      await deps.chunkRepository.createWithEmbedding(chunk, embedding);
      console.log("[worker:index] chunk_indexed", {
        documentId,
        chunkIndex: index + 1,
        dimensions: embedding.length
      });
    }

    await deps.prisma.document.update({
      where: { id: documentId },
      data: { status: "indexed" }
    });
    console.log("[worker:index] completed", { documentId, chunkCount: chunks.length });
  } catch (error) {
    console.error("[worker:index] failed", {
      documentId,
      message: error instanceof Error ? error.message : String(error)
    });
    await deps.prisma.document.update({
      where: { id: documentId },
      data: { status: "failed" }
    });
    throw error;
  }
}
