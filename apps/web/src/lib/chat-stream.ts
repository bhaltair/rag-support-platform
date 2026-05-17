import { fetchEventSource } from "@microsoft/fetch-event-source";
import type { ChatStreamEvent } from "@rag-support/shared";

export interface StreamChatInput {
  apiBaseUrl: string;
  conversationId: string;
  message: string;
  signal: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}

export function streamChat(input: StreamChatInput): Promise<void> {
  return fetchEventSource(`${input.apiBaseUrl}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversationId: input.conversationId,
      message: input.message
    }),
    signal: input.signal,
    onmessage(message) {
      if (!message.event || !message.data) {
        return;
      }

      input.onEvent({
        type: message.event as ChatStreamEvent["type"],
        payload: JSON.parse(message.data)
      } as ChatStreamEvent);
    }
  });
}
