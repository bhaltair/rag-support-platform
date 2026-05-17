import type { CitationDto, RetrievedChunk } from "@rag-support/shared";

interface CitationPanelProps {
  citations: CitationDto[];
  retrievedChunks: RetrievedChunk[];
  ticket?: { ticketId: string; summary: string };
}

export function CitationPanel({ citations, retrievedChunks, ticket }: CitationPanelProps) {
  return (
    <aside className="citation-panel" aria-label="检索证据">
      <div className="panel-header">
        <div>
          <p className="eyebrow">证据</p>
          <h2>引用与检索</h2>
        </div>
        <span className="metric-pill">{retrievedChunks.length} 个片段</span>
      </div>

      {ticket ? (
        <section className="ticket-alert" aria-live="polite">
          <span>已创建工单</span>
          <strong>{ticket.ticketId}</strong>
          <p>{ticket.summary}</p>
        </section>
      ) : null}

      <section className="citation-section">
        <h3>引用来源</h3>
        {citations.length > 0 ? (
          <div className="citation-list">
            {citations.map((citation) => (
              <article className="citation-card" key={`${citation.documentId}-${citation.chunkId}`}>
                <div className="citation-topline">
                  <strong>{citation.title}</strong>
                  <span>{formatScore(citation.score)}</span>
                </div>
                <p className="citation-section-name">{citation.section}</p>
                <blockquote>{citation.quote}</blockquote>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-copy">暂无引用来源。</p>
        )}
      </section>

      <section className="citation-section">
        <h3>检索片段</h3>
        {retrievedChunks.length > 0 ? (
          <div className="chunk-list">
            {retrievedChunks.map((chunk) => (
              <article className="chunk-card" key={chunk.id}>
                <div className="citation-topline">
                  <strong>{chunk.title}</strong>
                  <span>{formatScore(chunk.rerankScore)}</span>
                </div>
                <p className="citation-section-name">{chunk.section}</p>
                <p>{formatRerankReason(chunk.rerankReason)}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-copy">暂无检索片段。</p>
        )}
      </section>
    </aside>
  );
}

function formatScore(score: number): string {
  return score.toFixed(2);
}

function formatRerankReason(reason: string): string {
  const keywordHits = /keywordHits=([^;]+)/.exec(reason)?.[1] ?? "0";
  const titleBoost = /titleBoost=([^;]+)/.exec(reason)?.[1] ?? "0";
  const exactPhraseBoost = /exactPhraseBoost=([^;]+)/.exec(reason)?.[1] ?? "0";

  return `关键词命中 ${keywordHits} 个，标题加权 ${titleBoost}，精确短语加权 ${exactPhraseBoost}`;
}
