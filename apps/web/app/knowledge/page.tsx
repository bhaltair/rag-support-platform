import { AppShell } from "../../src/components/app-shell";

interface KnowledgeDocument {
  id: string;
  title: string;
  type?: string;
  tags?: string[];
  version?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export default async function KnowledgePage() {
  const result = await fetchJson<KnowledgeDocument[]>("/documents");
  const documents = Array.isArray(result.data) ? result.data : [];
  const indexedCount = documents.filter((document) => document.status === "indexed").length;
  const queuedCount = documents.filter((document) => document.status === "queued").length;

  return (
    <AppShell active="knowledge">
      <section className="dashboard-header">
        <div>
          <p className="eyebrow">知识库</p>
          <h2>已索引的产品文档</h2>
        </div>
        <span className="status-strip">{result.error ? "API 不可用" : `${documents.length} 篇文档`}</span>
      </section>

      <section className="dashboard-metrics" aria-label="知识库指标">
        <Metric label="已索引" value={indexedCount.toString()} />
        <Metric label="排队中" value={queuedCount.toString()} />
        <Metric label="其他状态" value={(documents.length - indexedCount - queuedCount).toString()} />
      </section>

      {result.error ? <EmptyState title="知识库 API 不可用" detail={result.error} /> : null}

      {documents.length > 0 ? (
        <section className="dashboard-list" aria-label="文档列表">
          {documents.map((document) => (
            <article className="dashboard-card" key={document.id}>
              <div className="card-topline">
                <div>
                  <h3>{document.title}</h3>
                  <p>{[formatDocumentType(document.type), document.version].filter(Boolean).join(" / ") || "文档"}</p>
                </div>
                <StatusBadge value={document.status ?? "unknown"} />
              </div>
              <div className="tag-row">
                {(document.tags ?? []).length > 0 ? (
                  document.tags?.map((tag) => <span key={tag}>{tag}</span>)
                ) : (
                  <span>暂无标签</span>
                )}
              </div>
              <p className="muted-line">更新于 {formatDate(document.updatedAt ?? document.createdAt)}</p>
            </article>
          ))}
        </section>
      ) : result.error ? null : (
        <EmptyState title="暂无文档" detail="创建或导入产品文档后，索引结果会显示在这里。" />
      )}
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  return <span className={`state-badge ${value.toLowerCase()}`}>{formatStatus(value)}</span>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="empty-panel">
      <h3>{title}</h3>
      <p>{detail}</p>
    </section>
  );
}

async function fetchJson<T>(path: string): Promise<{ data?: T; error?: string }> {
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, { cache: "no-store" });
    if (!response.ok) {
      return { error: `${path} 返回了 ${response.status}` };
    }
    return { data: (await response.json()) as T };
  } catch (error) {
    return { error: error instanceof Error ? error.message : `无法加载 ${path}` };
  }
}

function formatDocumentType(value?: string): string | undefined {
  if (!value) return undefined;
  if (value === "markdown") return "Markdown 文档";
  return value;
}

function formatStatus(value: string): string {
  const labels: Record<string, string> = {
    indexed: "已索引",
    indexing: "索引中",
    queued: "排队中",
    failed: "失败",
    unknown: "未知"
  };

  return labels[value.toLowerCase()] ?? value;
}

function formatDate(value?: string): string {
  if (!value) {
    return "暂无时间";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}
