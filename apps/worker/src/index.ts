import "./env";
import { PrismaClient } from "@prisma/client";
import { createRequire } from "node:module";
import { Worker } from "bullmq";
import { indexDocument } from "./index-document.job";
import { PrismaChunkRepository } from "./repositories/chunk.repository";

const require = createRequire(import.meta.url);
const { embeddingConfigFromEnv, OpenAiCompatibleEmbeddingProvider } =
  require("@rag-support/rag") as typeof import("@rag-support/rag");

const QUEUE_NAME = "documents";

function redisConnection() {
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
  const url = new URL(redisUrl);

  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: url.password || undefined
  };
}

const prisma = new PrismaClient();
const embeddingProvider = new OpenAiCompatibleEmbeddingProvider(embeddingConfigFromEnv(process.env, console));
const chunkRepository = new PrismaChunkRepository(prisma);

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    if (job.name !== "index-document") {
      throw new Error(`Unsupported job: ${job.name}`);
    }

    const documentId = job.data?.documentId;
    if (typeof documentId !== "string" || !documentId.trim()) {
      throw new Error("index-document job requires documentId");
    }

    await indexDocument(documentId, {
      prisma,
      embeddingProvider,
      chunkRepository
    });
  },
  {
    connection: redisConnection()
  }
);

worker.on("completed", (job) => {
  console.log(`Completed ${job.name} job ${job.id ?? ""}`.trim());
});

worker.on("failed", (job, error) => {
  console.error(`Failed ${job?.name ?? "unknown"} job ${job?.id ?? ""}`.trim(), error);
});

async function shutdown() {
  await worker.close();
  await prisma.$disconnect();
}

process.on("SIGINT", () => {
  void shutdown().finally(() => process.exit(0));
});

process.on("SIGTERM", () => {
  void shutdown().finally(() => process.exit(0));
});
