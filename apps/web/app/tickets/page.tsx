import { AppShell } from "../../src/components/app-shell";

interface Ticket {
  id: string;
  conversationId: string;
  question: string;
  summary: string;
  category: string;
  priority: string;
  status: string;
  evidence?: unknown;
  createdAt?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export default async function TicketsPage() {
  const result = await fetchJson<Ticket[]>("/tickets");
  const tickets = Array.isArray(result.data) ? result.data : [];
  const openCount = tickets.filter((ticket) => ticket.status === "open").length;
  const highPriorityCount = tickets.filter((ticket) => ["high", "urgent"].includes(ticket.priority)).length;

  return (
    <AppShell active="tickets">
      <section className="dashboard-header">
        <div>
          <p className="eyebrow">升级处理</p>
          <h2>客服工单</h2>
        </div>
        <span className="status-strip">{result.error ? "API 不可用" : `${tickets.length} 个工单`}</span>
      </section>

      <section className="dashboard-metrics" aria-label="工单指标">
        <Metric label="待处理" value={openCount.toString()} />
        <Metric label="高优先级" value={highPriorityCount.toString()} />
        <Metric label="已关闭" value={(tickets.length - openCount).toString()} />
      </section>

      {result.error ? <EmptyState title="工单 API 不可用" detail={result.error} /> : null}

      {tickets.length > 0 ? (
        <section className="dashboard-list" aria-label="工单列表">
          {tickets.map((ticket) => (
            <article className="dashboard-card" key={ticket.id}>
              <div className="card-topline">
                <div>
                  <h3>{ticket.summary}</h3>
                  <p>{ticket.question}</p>
                </div>
                <StatusBadge value={ticket.status} />
              </div>
              <dl className="detail-grid">
                <div>
                  <dt>优先级</dt>
                  <dd>{formatPriority(ticket.priority)}</dd>
                </div>
                <div>
                  <dt>类别</dt>
                  <dd>{formatCategory(ticket.category)}</dd>
                </div>
                <div>
                  <dt>会话</dt>
                  <dd>{ticket.conversationId}</dd>
                </div>
                <div>
                  <dt>证据</dt>
                  <dd>{countEvidence(ticket.evidence)} 个片段</dd>
                </div>
              </dl>
              <p className="muted-line">创建于 {formatDate(ticket.createdAt)}</p>
            </article>
          ))}
        </section>
      ) : result.error ? null : (
        <EmptyState
          title="暂无升级工单"
          detail="当回答置信度较低时，系统会在这里创建工单，并附上检索证据。"
        />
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

function countEvidence(evidence: unknown): number {
  return Array.isArray(evidence) ? evidence.length : 0;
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

function formatStatus(value: string): string {
  const labels: Record<string, string> = {
    open: "待处理",
    closed: "已关闭",
    resolved: "已解决",
    pending: "待确认"
  };

  return labels[value.toLowerCase()] ?? value;
}

function formatPriority(value: string): string {
  const labels: Record<string, string> = {
    low: "低",
    medium: "中",
    high: "高",
    urgent: "紧急"
  };

  return labels[value.toLowerCase()] ?? value;
}

function formatCategory(value: string): string {
  const labels: Record<string, string> = {
    pricing: "价格套餐",
    security: "安全合规",
    integration: "集成",
    integrations: "集成",
    product: "产品问题",
    support: "客服支持"
  };

  return labels[value.toLowerCase()] ?? value;
}
