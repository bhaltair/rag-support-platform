import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { EmbeddingProvider } from "@rag-support/rag";
import { PrismaService } from "../prisma/prisma.service";

export const EMBEDDING_PROVIDER = Symbol("EMBEDDING_PROVIDER");

export interface RetrieveFilters {
  tags?: string[];
  documentIds?: string[];
}

export interface ChunkSearchInput {
  workspaceId: string;
  query: string;
  filters?: RetrieveFilters;
  limit: number;
}

export interface ChunkCandidate {
  id: string;
  documentId: string;
  title: string;
  section: string;
  text: string;
  score: number;
}

interface ChunkSearchRow {
  id: string;
  documentId: string;
  title: string;
  section: string;
  text: string;
  score: number | string;
}

@Injectable()
export class ChunkRepository {
  // ChunkRepository 只负责“怎么从数据库找候选片段”。
  // 上层 RagService 会把这里返回的 vector/keyword 候选合并、去重、rerank。
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider
  ) {}

  async vectorSearch(input: ChunkSearchInput): Promise<ChunkCandidate[]> {
    const startedAt = Date.now();
    console.log("[rag:vector] embedding_query", {
      workspaceId: input.workspaceId,
      queryLength: input.query.length,
      limit: input.limit,
      filters: input.filters ?? {}
    });
    // 查询时也必须调用同一个 embedding provider，保证 query 向量和文档向量处在同一向量空间。
    const embedding = await this.embeddingProvider.embed(input.query);
    console.log("[rag:vector] query_embedding_ready", {
      workspaceId: input.workspaceId,
      dimensions: embedding.length,
      durationMs: Date.now() - startedAt
    });
    const queryVector = toVectorLiteral(embedding);

    // pgvector 核心查询：用 cosine distance (<=>) 排序，距离越小表示越相似。
    const rows = await this.prisma.$queryRaw<ChunkSearchRow[]>(Prisma.sql`
      SELECT
        c.id,
        c."documentId",
        d.title,
        c.section,
        c.text,
        1 - (c.embedding <=> ${queryVector}::vector) AS score
      FROM "DocumentChunk" c
      INNER JOIN "Document" d ON d.id = c."documentId"
      WHERE d."workspaceId" = ${input.workspaceId}
        AND d.status = 'indexed'
        AND c.embedding IS NOT NULL
        ${filterSql(input.filters)}
      ORDER BY c.embedding <=> ${queryVector}::vector
      LIMIT ${input.limit}
    `);

    console.log("[rag:vector] search_completed", {
      workspaceId: input.workspaceId,
      resultCount: rows.length,
      durationMs: Date.now() - startedAt
    });

    return rows.map(toCandidate);
  }

  async keywordSearch(input: ChunkSearchInput): Promise<ChunkCandidate[]> {
    // 关键词召回作为向量检索的补充：对专有名词、版本号、短 query 往往更稳。
    const terms = keywordTerms(input.query);
    if (terms.length === 0) {
      return [];
    }

    const rows = await this.prisma.$queryRaw<ChunkSearchRow[]>(Prisma.sql`
      SELECT
        c.id,
        c."documentId",
        d.title,
        c.section,
        c.text,
        (
          ${Prisma.join(
            terms.map((term) => Prisma.sql`
              CASE WHEN lower(d.title || ' ' || c.section || ' ' || c.text) LIKE ${`%${term}%`} THEN 0.2 ELSE 0 END
            `),
            " + "
          )}
        ) AS score
      FROM "DocumentChunk" c
      INNER JOIN "Document" d ON d.id = c."documentId"
      WHERE d."workspaceId" = ${input.workspaceId}
        AND d.status = 'indexed'
        AND (
          ${Prisma.join(
            terms.map((term) => Prisma.sql`lower(d.title || ' ' || c.section || ' ' || c.text) LIKE ${`%${term}%`}`),
            " OR "
          )}
        )
        ${filterSql(input.filters)}
      ORDER BY score DESC
      LIMIT ${input.limit}
    `);

    return rows.map(toCandidate);
  }
}

function filterSql(filters: RetrieveFilters | undefined): Prisma.Sql {
  // metadata filter 在 SQL 层执行，避免不相关文档先进入候选集再被 rerank。
  const clauses: Prisma.Sql[] = [];

  if (filters?.tags?.length) {
    clauses.push(Prisma.sql`AND d.tags && ARRAY[${Prisma.join(filters.tags)}]::text[]`);
  }

  if (filters?.documentIds?.length) {
    clauses.push(Prisma.sql`AND d.id IN (${Prisma.join(filters.documentIds)})`);
  }

  return clauses.length ? Prisma.join(clauses, " ") : Prisma.empty;
}

function toCandidate(row: ChunkSearchRow): ChunkCandidate {
  return {
    id: row.id,
    documentId: row.documentId,
    title: row.title,
    section: row.section,
    text: row.text,
    score: Number(row.score)
  };
}

function toVectorLiteral(values: number[]): string {
  return `[${values.map((value) => value.toFixed(2)).join(",")}]`;
}

function keywordTerms(query: string): string[] {
  const stopWords = new Set([
    "a",
    "an",
    "and",
    "are",
    "do",
    "does",
    "how",
    "i",
    "in",
    "is",
    "many",
    "of",
    "on",
    "the",
    "to",
    "what",
    "when",
    "with",
    "you"
  ]);

  return Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, " ")
        .split(/\s+/)
        .map((term) => term.trim())
        .filter((term) => term.length >= 3 && !stopWords.has(term))
    )
  ).slice(0, 8);
}
