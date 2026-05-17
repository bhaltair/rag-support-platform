import { Module } from "@nestjs/common";
import { SupportAgentService } from "../agent/support-agent.service";
import { RagModule } from "../rag/rag.module";
import { TicketsModule } from "../tickets/tickets.module";
import { ChatController } from "./chat.controller";
import { DeepSeekStreamingProvider } from "./deepseek.provider";
import { AI_STREAMING_PROVIDER, ChatService } from "./chat.service";
import { QueryRewriteService } from "./query-rewrite.service";

@Module({
  imports: [RagModule, TicketsModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    QueryRewriteService,
    SupportAgentService,
    DeepSeekStreamingProvider,
    {
      provide: AI_STREAMING_PROVIDER,
      useExisting: DeepSeekStreamingProvider
    }
  ],
  exports: [ChatService]
})
export class ChatModule {}
