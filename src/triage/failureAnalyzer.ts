import type { AIProvider } from '../ai/provider.ts';
import type { FailureTriageInput, FailureTriageResult, HealingEvent } from '../types.ts';

export async function analyzeFailure(
  aiProvider: AIProvider,
  input: FailureTriageInput,
): Promise<FailureTriageResult> {
  return aiProvider.triageFailure(input);
}

export function renderHealingPatchMarkdown(events: HealingEvent[]): string {
  if (events.length === 0) {
    return [
      '# Self-Healing Locator Patch Report',
      '',
      'No locator healings were triggered during this test run. All primary selectors matched cleanly.',
      '',
    ].join('\n');
  }

  const deduped = new Map<string, HealingEvent>();
  for (const event of events) {
    const key = `${event.originalSelector} -> ${event.healedSelector}`;
    if (!deduped.has(key)) {
      deduped.set(key, event);
    }
  }

  const rows = Array.from(deduped.values()).map(
    (e) =>
      `| \`${e.originalSelector}\` | \`${e.healedSelector}\` | ${e.confidence.toFixed(2)} | ${e.providerName} | ${e.cacheHit ? 'Yes' : 'No'} | ${e.reasoning.replace(/\|/g, '\\|')} |`,
  );

  const patchSnippets = Array.from(deduped.values())
    .map(
      (e) => [
        `// Test: ${e.testTitle} (${e.intentDescription ?? 'no intent note'})`,
        `- selector: '${e.originalSelector}'`,
        `+ selector: '${e.healedSelector}'`,
      ].join('\n'),
    )
    .join('\n\n');

  return [
    '# Self-Healing Locator Patch Report',
    '',
    `Generated at: ${new Date().toISOString()}`,
    `Unique healed selectors: **${deduped.size}** (total healing events: ${events.length})`,
    '',
    '## Summary Table',
    '',
    '| Original Selector | Healed Selector | Confidence | Provider | Cache Hit | Reasoning |',
    '|---|---|---:|---|---|---|',
    ...rows,
    '',
    '## Suggested Selector Diff',
    '',
    '```diff',
    patchSnippets,
    '```',
    '',
  ].join('\n');
}

export interface TriagedTestFailure {
  testTitle: string;
  testFile: string;
  errorMessage: string;
  triage: FailureTriageResult;
}

export function renderTriageMarkdown(failures: TriagedTestFailure[]): string {
  if (failures.length === 0) {
    return [
      '# AI Failure Triage Report',
      '',
      'All tests passed. No failures to triage.',
      '',
    ].join('\n');
  }

  const sections = failures.map((f, idx) =>
    [
      `## ${idx + 1}. ${f.testTitle}`,
      `- **File:** \`${f.testFile}\``,
      `- **Category:** \`${f.triage.category}\``,
      `- **Flaky Candidate:** ${f.triage.isFlakyCandidate ? 'Yes' : 'No'}`,
      `- **Likely Cause:** ${f.triage.likelyCause}`,
      `- **Recommended Action:** ${f.triage.recommendedAction}`,
      `- **Analyzer:** ${f.triage.providerName}`,
      '',
      '```',
      f.errorMessage.slice(0, 600),
      '```',
      '',
    ].join('\n'),
  );

  return [
    '# AI Failure Triage Report',
    '',
    `Generated at: ${new Date().toISOString()}`,
    `Total failed tests analyzed: **${failures.length}**`,
    '',
    ...sections,
  ].join('\n');
}
