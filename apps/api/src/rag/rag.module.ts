import { Module } from "@nestjs/common";
import { embeddingConfigFromEnv, OpenAiCompatibleEmbeddingProvider } from "@rag-support/rag";
import { PrismaService } from "../prisma/prisma.service";
import { ChunkRepository, EMBEDDING_PROVIDER } from "./chunk.repository";
import { RagService } from "./rag.service";

@Module({
  providers: [
    ChunkRepository,
    RagService,
    PrismaService,
    {
      provide: EMBEDDING_PROVIDER,
      useFactory: () => new OpenAiCompatibleEmbeddingProvider(embeddingConfigFromEnv(process.env, console))
    }
  ],
  exports: [RagService]
})
export class RagModule {}
