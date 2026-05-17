import type { CitationDto, RetrievedChunk } from "@rag-support/shared";

export interface CitationOptions {
  maxQuoteChars?: number;
}

export function buildCitations(chunks: RetrievedChunk[], options: CitationOptions = {}): CitationDto[] {
  const seen = new Set<string>();
  const maxQuoteChars = options.maxQuoteChars ?? 180;
  const citations: CitationDto[] = [];

  for (const chunk of chunks) {
    if (seen.has(chunk.id)) {
      continue;
    }

    seen.add(chunk.id);
    citations.push({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      title: chunk.title,
      section: chunk.section,
      quote: compactQuote(chunk.text, maxQuoteChars),
      score: chunk.rerankScore
    });
  }

  return citations;
}

function compactQuote(text: string, maxQuoteChars: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxQuoteChars) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(0, maxQuoteChars - 1)).trimEnd()}...`;
}
