import { Body, Controller, Post, Req, Res } from "@nestjs/common";
import { ChatRequestDto, ChatService } from "./chat.service";

interface SseResponse {
  setHeader(name: string, value: string): void;
  write(chunk: string): void;
  end(): void;
}

interface SseRequest {
  on(event: "close", listener: () => void): void;
}

@Controller("chat")
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post("stream")
  async stream(@Body() body: ChatRequestDto, @Res() res: SseResponse, @Req() req: SseRequest): Promise<void> {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    req.on("close", () => {
      this.chatService.cancel(body.conversationId);
    });

    await this.chatService.streamAnswer(body, {
      emit: (event, payload) => writeSse(res, event, payload)
    });

    res.end();
  }
}

export function writeSse(
  res: SseResponse,
  event: string,
  data: unknown
): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}
