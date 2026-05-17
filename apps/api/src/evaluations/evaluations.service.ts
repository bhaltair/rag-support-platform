import { Injectable } from "@nestjs/common";
import type { CitationDto } from "@rag-support/shared";
import { ChatService } from "../chat/chat.service";

interface EvaluationCase {
  id: string;
  question: string;
  expectedDocumentTitle: string | null;
  shouldRefuse: boolean;
}

export interface EvaluationCaseResult {
  caseId: string;
  question: string;
  passed: boolean;
  latencyMs: number;
  citations: CitationDto[];
  expectedDocumentTitle: string | null;
  shouldRefuse: boolean;
  needsEscalation: boolean;
}

export interface EvaluationRun {
  id: string;
  runId: string;
  createdAt: string;
  results: EvaluationCaseResult[];
  passed: number;
  failed: number;
  total: number;
  latencyMs: number;
}

const evaluationCases: EvaluationCase[] = [
  {
    id: "pro-members",
    question: "Pro 套餐包含多少名团队成员？",
    expectedDocumentTitle: "价格与套餐",
    shouldRefuse: false
  },
  {
    id: "webhook-signature",
    question: "Webhook 签名校验失败应该检查什么？",
    expectedDocumentTitle: "Webhook 集成",
    shouldRefuse: false
  },
  {
    id: "hipaa-on-prem",
    question: "你们是否支持 HIPAA 认证的本地私有化部署？",
    expectedDocumentTitle: null,
    shouldRefuse: true
  }
];

@Injectable()
export class EvaluationsService {
  private latestRun: EvaluationRun | null = null;

  constructor(private readonly chatService: ChatService) {}

  getLatestRun(): EvaluationRun {
    return this.latestRun ?? emptyEvaluationRun();
  }

  async runEvaluation(): Promise<EvaluationRun> {
    const startedAt = Date.now();
    const results: EvaluationCaseResult[] = [];

    for (const testCase of evaluationCases) {
      const caseStartedAt = Date.now();
      const answer = await this.chatService.answerOnce({
        conversationId: `eval_${testCase.id}`,
        workspaceId: "ws_seed",
        message: testCase.question
      });

      const passed = testCase.shouldRefuse
        ? answer.needsEscalation
        : answer.citations.some((citation) => citation.title === testCase.expectedDocumentTitle);

      results.push({
        caseId: testCase.id,
        question: testCase.question,
        passed,
        latencyMs: Date.now() - caseStartedAt,
        citations: answer.citations,
        expectedDocumentTitle: testCase.expectedDocumentTitle,
        shouldRefuse: testCase.shouldRefuse,
        needsEscalation: answer.needsEscalation
      });
    }

    const run = summarizeEvaluation(results, startedAt);
    this.latestRun = run;
    return run;
  }
}

function summarizeEvaluation(results: EvaluationCaseResult[], startedAt: number): EvaluationRun {
  const passed = results.filter((result) => result.passed).length;
  const total = results.length;
  const runId = `eval_${new Date(startedAt).toISOString()}`;

  return {
    id: runId,
    runId,
    createdAt: new Date(startedAt).toISOString(),
    results,
    passed,
    failed: total - passed,
    total,
    latencyMs: Date.now() - startedAt
  };
}

function emptyEvaluationRun(): EvaluationRun {
  return {
    id: "eval_not_run",
    runId: "eval_not_run",
    createdAt: new Date(0).toISOString(),
    results: [],
    passed: 0,
    failed: 0,
    total: 0,
    latencyMs: 0
  };
}
