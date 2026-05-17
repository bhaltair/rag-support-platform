import { Injectable } from "@nestjs/common";
import type { AiStreamingProvider } from "./chat.service";

interface DeepSeekStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
}

@Injectable()
export class DeepSeekStreamingProvider implements AiStreamingProvider {
  private readonly apiKey = process.env.DEEPSEEK_API_KEY ?? process.env.OPENAI_API_KEY;
  private readonly baseUrl = trimTrailingSlash(process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com");
  private readonly model = process.env.DEEPSEEK_MODEL ?? "deepseek-v4-flash";
  private readonly thinking = process.env.DEEPSEEK_THINKING ?? "disabled";

  async *streamAnswer(prompt: string, options: { signal?: AbortSignal } = {}): AsyncIterable<string> {
    if (!this.apiKey) {
      throw new Error("缺少 DEEPSEEK_API_KEY，请在 .env 中配置 DeepSeek API Key。");
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "user", content: prompt }],
        stream: true,
        thinking: { type: this.thinking }
      }),
      signal: options.signal
    });

    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => "");
      throw new Error(`DeepSeek API 请求失败：${response.status} ${detail}`.trim());
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const text = line.trim();
        if (!text.startsWith("data:")) {
          continue;
        }

        const payload = text.slice("data:".length).trim();
        if (!payload || payload === "[DONE]") {
          continue;
        }

        const chunk = JSON.parse(payload) as DeepSeekStreamChunk;
        const delta = chunk.choices?.[0]?.delta;
        const content = delta?.content ?? "";

        if (content) {
          yield content;
        }
      }
    }
  }
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}
