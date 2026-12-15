import fs from 'node:fs';
import path from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { createAIProvider, type AIProvider } from '../ai/provider.ts';
import { HealingEventLogger } from '../healing/healingCache.ts';
import {
  analyzeFailure,
  renderHealingPatchMarkdown,
  renderTriageMarkdown,
  type TriagedTestFailure,
} from './failureAnalyzer.ts';

function stripAnsi(input: string): string {
  return input.replace(/\u001b\[[0-9;]*m/g, '');
}

export default class AITriageReporter implements Reporter {
  private readonly aiProvider: AIProvider;
  private readonly eventLogger: HealingEventLogger;
  private readonly failures: TriagedTestFailure[] = [];

  constructor() {
    this.aiProvider = createAIProvider();
    this.eventLogger = new HealingEventLogger();
  }

  onBegin(_config: FullConfig, _suite: Suite): void {
    this.eventLogger.clear();
  }

  async onTestEnd(test: TestCase, result: TestResult): Promise<void> {
    if (result.status === 'passed' || result.status === 'skipped') {
      return;
    }

    const errorMessage = stripAnsi(result.error?.message ?? 'Unknown test failure');
    const errorStack = stripAnsi(result.error?.stack ?? '');

    const consoleErrors = result.stderr
      .map((chunk) => stripAnsi(chunk.toString()))
      .filter((line) => line.trim().length > 0);

    const networkErrors: string[] = [];
    for (const attachment of result.attachments) {
      if (attachment.name === 'network-errors' && attachment.body) {
        networkErrors.push(attachment.body.toString('utf-8'));
      }
    }

    const healingAnnotation = test.annotations.find((a) => a.type === 'healing-attempts');
    const healingAttempts = healingAnnotation ? Number(healingAnnotation.description ?? '0') : 0;

    const triage = await analyzeFailure(this.aiProvider, {
      testTitle: test.title,
      testFile: path.relative(process.cwd(), test.location.file),
      errorMessage,
      errorStack,
      consoleErrors,
      networkErrors,
      healingAttempts,
    });

    this.failures.push({
      testTitle: test.title,
      testFile: path.relative(process.cwd(), test.location.file),
      errorMessage,
      triage,
    });
  }

  async onEnd(_result: FullResult): Promise<void> {
    const reportsDir = path.resolve('reports');
    fs.mkdirSync(reportsDir, { recursive: true });

    const events = this.eventLogger.readAll();
    const patchMd = renderHealingPatchMarkdown(events);
    fs.writeFileSync(path.join(reportsDir, 'healing-patches.md'), patchMd, 'utf-8');

    const triageMd = renderTriageMarkdown(this.failures);
    fs.writeFileSync(path.join(reportsDir, 'ai-triage-report.md'), triageMd, 'utf-8');
  }
}
