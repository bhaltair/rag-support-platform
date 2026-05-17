export interface RetrievedChunk {
  id: string;
  documentId: string;
  title: string;
  section: string;
  text: string;
  score: number;
  rerankScore: number;
  rerankReason: string;
}

export interface CitationDto {
  chunkId: string;
  documentId: string;
  title: string;
  section: string;
  quote: string;
  score: number;
}
