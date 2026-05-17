export interface Candidate {
  id: string;
  title: string;
  section: string;
  text: string;
  score: number;
}

export interface RerankedChunk extends Candidate {
  rerankScore: number;
  rerankReason: string;
}

export function rerankChunks(query: string, chunks: Candidate[]): RerankedChunk[] {
  // 第一阶段检索只负责“召回候选”；rerank 负责把更像答案依据的片段排到前面。
  // 当前实现是轻量可解释版本：关键词命中、标题/章节命中、完整短语命中都会加分。
  const terms = uniqueTerms(query);

  return chunks
    .map((chunk) => {
      const haystack = normalize(`${chunk.title} ${chunk.section} ${chunk.text}`);
      const titleAndSection = normalize(`${chunk.title} ${chunk.section}`);
      const keywordHits = terms.filter((term) => haystack.includes(term)).length;
      const titleBoost = terms.some((term) => titleAndSection.includes(term)) ? 0.12 : 0;
      const exactPhraseBoost = haystack.includes(normalize(query)) && query.trim().length > 0 ? 0.08 : 0;
      const rerankScore = roundScore(chunk.score + keywordHits * 0.03 + titleBoost + exactPhraseBoost);

      return {
        ...chunk,
        rerankScore,
        rerankReason: `keywordHits=${keywordHits};titleBoost=${titleBoost};exactPhraseBoost=${exactPhraseBoost}`
      };
    })
    .sort((a, b) => b.rerankScore - a.rerankScore || b.score - a.score);
}

function uniqueTerms(query: string): string[] {
  return Array.from(new Set(normalize(query).split(/\s+/).filter((term) => term.length > 0)));
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function roundScore(score: number): number {
  return Math.round(score * 10000) / 10000;
}
