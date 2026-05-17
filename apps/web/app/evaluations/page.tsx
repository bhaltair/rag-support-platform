import { AppShell } from "../../src/components/app-shell";

interface EvaluationCaseResult {
  caseId?: string;
  id?: string;
  question?: string;
  passed?: boolean;
  latencyMs?: number;
  citations?: { title?: string }[];
  expectedDocumentTitle?: string | null;
  shouldRefuse?: boolean;
  needsEscalation?: boolean;
}

interface EvaluationRun {
  id?: string;
  runId?: string;
  passed?: number;
  failed?: number;
  total?: number;
  latencyMs?: number;
  createdAt?: string;
  results?: EvaluationCaseResult[];
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export default async function EvaluationsPage() {
  const result = await fetchJson<EvaluationRun | EvaluationRun[]>("/evaluations");
  const runs = normalizeRuns(result.data);
  const latest = runs[0];
  const cases = latest?.results ?? [];
  const passed = latest?.passed ?? cases.filter((item) => item.passed).length;
  const total = latest?.total ?? cases.length;
  const failed = latest?.failed ?? Math.max(total - passed, 0);

  return (
    <AppShell active="evaluations">
      <section className="dashboard-header">
        <div>
          <p className="eyebrow">质量评测</p>
          <h2>RAG 评测</h2>
        </div>
        <span className="status-strip">{result.error ? "API 不可用" : `${runs.length} 次运行`}</span>
      </section>

      <section className="dashboard-metrics" aria-label="评测指标">
        <Metric label="通过" value={passed.toString()} />
        <Metric label="失败" value={failed.toString()} />
        <Metric label="延迟" value={formatLatency(latest?.latencyMs)} />
      </section>

      {result.error ? (
        <EmptyState title="评测 API 不可用" detail={`${result.error}。API 恢复后，这里会展示最近一次评测结果。`} />
      ) : null}

      {cases.length > 0 ? (
        <section className="dashboard-list" aria-label="评测用例">
          {cases.map((testCase, index) => (
            <article className="dashboard-card" key={testCase.caseId ?? testCase.id ?? `case-${index}`}>
              <div className="card-topline">
                <div>
                  <h3>{testCase.caseId ?? testCase.id ?? "评测用例"}</h3>
                  <p>{testCase.question ?? "未返回问题文本。"}</p>
                </div>
                <StatusBadge passed={Boolean(testCase.passed)} />
              </div>
              <dl className="detail-grid">
                <div>
                  <dt>延迟</dt>
                  <dd>{formatLatency(testCase.latencyMs)}</dd>
                </div>
                <div>
                  <dt>引用</dt>
                  <dd>{formatCitations(testCase.citations)}</dd>
                </div>
                <div>
                  <dt>期望</dt>
                  <dd>{formatExpectation(testCase)}</dd>
                </div>
                <div>
                  <dt>工单</dt>
                  <dd>{testCase.needsEscalation ? "已升级" : "未升级"}</dd>
                </div>
              </dl>
            </article>
          ))}
        </section>
      ) : result.error ? null : (
        <EmptyState
          title="暂无评测记录"
          detail="运行评测接口后，这里会展示引用校验、拒答校验和整体通过情况。"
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

function StatusBadge({ passed }: { passed: boolean }) {
  return <span className={`state-badge ${passed ? "passed" : "failed"}`}>{passed ? "通过" : "失败"}</span>;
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

function normalizeRuns(data?: EvaluationRun | EvaluationRun[]): EvaluationRun[] {
  if (!data) {
    return [];
  }

  return Array.isArray(data) ? data : [data];
}

function formatLatency(value?: number): string {
  return typeof value === "number" ? `${value}ms` : "暂无";
}

function formatCitations(citations?: { title?: string }[]): string {
  if (!citations?.length) {
    return "无";
  }

  return citations.map((citation) => citation.title ?? "未命名").join(", ");
}

function formatExpectation(testCase: EvaluationCaseResult): string {
  if (testCase.shouldRefuse) {
    return "应拒答/升级";
  }

  return testCase.expectedDocumentTitle ? `应引用 ${testCase.expectedDocumentTitle}` : "无指定引用";
}
