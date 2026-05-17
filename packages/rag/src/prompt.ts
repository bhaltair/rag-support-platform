import type { RetrievedChunk } from "@rag-support/shared";

export interface RagPromptInput {
  question: string;
  chunks: RetrievedChunk[];
}

export function buildRagPrompt(input: RagPromptInput): string {
  // 这是最终回答阶段的 prompt：只把 rerank 后的片段交给 LLM，降低幻觉概率。
  // 如果没有可靠上下文，也明确要求模型说明知识库信息不足。
  const context = input.chunks.length > 0
    ? input.chunks.map(formatChunkForPrompt).join("\n\n")
    : "没有检索到相关的知识库片段。";

  return [
    "你是一个 SaaS 客服助手。",
    "只能根据提供的知识库上下文回答。",
    "如果上下文不足，请说明知识库没有足够信息，并建议升级给人工客服处理。",
    "回答时引用支持结论的片段编号。",
    "",
    "知识库上下文：",
    context,
    "",
    `用户问题：${input.question}`,
    "",
    "回答："
  ].join("\n");
}

function formatChunkForPrompt(chunk: RetrievedChunk): string {
  return [
    `[${chunk.id}] ${chunk.title} / ${chunk.section}`,
    `分数：${chunk.rerankScore}`,
    chunk.text
  ].join("\n");
}
