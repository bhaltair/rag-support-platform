export interface ChunkInput {
  documentId: string;
  maxChars: number;
  overlapChars: number;
}

export interface TextChunk {
  documentId: string;
  section: string;
  text: string;
  tokenEstimate: number;
}

export function chunkMarkdown(markdown: string, input: ChunkInput): TextChunk[] {
  validateChunkInput(input);

  const lines = markdown.split(/\r?\n/);
  const headings: string[] = [];
  const chunks: TextChunk[] = [];
  let buffer = "";
  let bufferSection = sectionFromHeadings(headings);

  for (const line of lines) {
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      flushBuffer();
      const depth = heading[1].length;
      headings[depth - 1] = heading[2].trim();
      headings.length = depth;
      bufferSection = sectionFromHeadings(headings);
      continue;
    }

    if (!buffer.trim()) {
      bufferSection = sectionFromHeadings(headings);
    }

    buffer += `${line}\n`;
    while (buffer.length >= input.maxChars) {
      const text = buffer.slice(0, input.maxChars);
      chunks.push(toChunk(text, bufferSection, input.documentId));
      buffer = buffer.slice(Math.max(0, input.maxChars - input.overlapChars));
      bufferSection = sectionFromHeadings(headings);
    }
  }

  flushBuffer();
  return chunks;

  function flushBuffer() {
    if (!buffer.trim()) {
      buffer = "";
      return;
    }

    chunks.push(toChunk(buffer, bufferSection, input.documentId));
    buffer = "";
  }
}

function validateChunkInput(input: ChunkInput) {
  if (!input.documentId.trim()) {
    throw new Error("documentId is required");
  }
  if (!Number.isInteger(input.maxChars) || input.maxChars <= 0) {
    throw new Error("maxChars must be a positive integer");
  }
  if (!Number.isInteger(input.overlapChars) || input.overlapChars < 0) {
    throw new Error("overlapChars must be a non-negative integer");
  }
  if (input.overlapChars >= input.maxChars) {
    throw new Error("overlapChars must be smaller than maxChars");
  }
}

function sectionFromHeadings(headings: string[]): string {
  return headings.filter(Boolean).join(" > ") || "Untitled";
}

function toChunk(text: string, section: string, documentId: string): TextChunk {
  const trimmed = text.trim();
  return {
    documentId,
    section,
    text: trimmed,
    tokenEstimate: Math.max(1, Math.ceil(trimmed.length / 4))
  };
}
