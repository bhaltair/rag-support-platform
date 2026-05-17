import { Module } from "@nestjs/common";
import { ChatModule } from "./chat/chat.module";
import { DocumentsModule } from "./documents/documents.module";
import { EvaluationsModule } from "./evaluations/evaluations.module";
import { PrismaService } from "./prisma/prisma.service";
import { RagModule } from "./rag/rag.module";
import { TicketsModule } from "./tickets/tickets.module";

@Module({
  imports: [DocumentsModule, RagModule, TicketsModule, ChatModule, EvaluationsModule],
  providers: [PrismaService],
  exports: [PrismaService]
})
export class AppModule {}
