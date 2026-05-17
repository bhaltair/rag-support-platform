import { chunkMarkdown, embeddingConfigFromEnv, OpenAiCompatibleEmbeddingProvider } from "@rag-support/rag";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { readFileSync } from "fs";
import { resolve } from "path";

interface SeedDocument {
  id: string;
  title: string;
  relativePath: string;
  tags: string[];
  version: string;
}

const workspaceId = "ws_seed";
const repositoryRoot = resolve(__dirname, "../../..");

loadEnv({ path: resolve(repositoryRoot, ".env") });

const prisma = new PrismaClient();
const embeddingProvider = new OpenAiCompatibleEmbeddingProvider(embeddingConfigFromEnv(process.env, console));

const seedDocuments: SeedDocument[] = [
  {
    id: "doc_pricing",
    title: "价格与套餐",
    relativePath: "seed/knowledge/pricing.md",
    tags: ["价格", "套餐"],
    version: "2026.05"
  },
  {
    id: "doc_webhooks",
    title: "Webhook 集成",
    relativePath: "seed/knowledge/webhooks.md",
    tags: ["Webhook", "集成"],
    version: "2026.05"
  },
  {
    id: "doc_data_retention",
    title: "数据保留",
    relativePath: "seed/knowledge/data-retention.md",
    tags: ["安全", "数据保留"],
    version: "2026.05"
  }
];

async function main() {
  console.log("[seed] start", { workspaceId, documentCount: seedDocuments.length });
  const workspace = await prisma.workspace.upsert({
    where: { id: workspaceId },
    update: { name: "演示 SaaS 工作区" },
    create: { id: workspaceId, name: "演示 SaaS 工作区" }
  });

  for (const document of seedDocuments) {
    await seedDocument(workspace.id, document);
  }

  console.log("[seed] completed", { workspaceId });
}

async function seedDocument(workspaceId: string, document: SeedDocument) {
  const content = readFileSync(resolve(repositoryRoot, document.relativePath), "utf8");
  console.log("[seed] document_upsert", {
    documentId: document.id,
    title: document.title,
    contentLength: content.length
  });

  await prisma.document.upsert({
    where: { id: document.id },
    update: {
      workspaceId,
      title: document.title,
      type: "markdown",
      tags: document.tags,
      version: document.version,
      status: "indexed",
      content
    },
    create: {
      id: document.id,
      workspaceId,
      title: document.title,
      type: "markdown",
      tags: document.tags,
      version: document.version,
      status: "indexed",
      content
    }
  });

  const chunks = chunkMarkdown(content, {
    documentId: document.id,
    maxChars: 1200,
    overlapChars: 160
  });

  await prisma.documentChunk.deleteMany({ where: { documentId: document.id } });
  console.log("[seed] chunks_created", { documentId: document.id, chunkCount: chunks.length });

  if (chunks.length > 0) {
    for (const [index, chunk] of chunks.entries()) {
      const chunkId = `${document.id}_chunk_${index + 1}`;
      console.log("[seed] embedding_chunk", {
        chunkId,
        documentId: document.id,
        section: chunk.section,
        textLength: chunk.text.length
      });
      const embedding = await embeddingProvider.embed(chunk.text);
      await prisma.documentChunk.create({
        data: {
          id: chunkId,
          documentId: document.id,
          section: chunk.section,
          text: chunk.text,
          tokenEstimate: chunk.tokenEstimate
        }
      });
      await prisma.$executeRawUnsafe(
        'UPDATE "DocumentChunk" SET embedding = $1::vector WHERE id = $2',
        toVectorLiteral(embedding),
        chunkId
      );
      console.log("[seed] chunk_indexed", {
        chunkId,
        dimensions: embedding.length
      });
    }
  }
}

function toVectorLiteral(values: number[]): string {
  return `[${values.map((value) => value.toFixed(2)).join(",")}]`;
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
