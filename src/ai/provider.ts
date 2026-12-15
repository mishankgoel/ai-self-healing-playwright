import type {
  DOMCandidate,
  FailureTriageInput,
  FailureTriageResult,
  HealingRequest,
  HealingSuggestion,
  InteractionAction,
  TriageCategory,
} from '../types.ts';

export interface AIProvider {
  readonly name: string;
  suggestReplacementLocator(request: HealingRequest): Promise<HealingSuggestion | null>;
  triageFailure(input: FailureTriageInput): Promise<FailureTriageResult>;
}

const SYNONYM_GROUPS: string[][] = [
  ['cart', 'bag', 'basket', 'trolley'],
  ['promo', 'voucher', 'discount', 'coupon', 'code'],
  ['checkout', 'order', 'purchase', 'buy', 'pay', 'submit', 'complete', 'place'],
  ['search', 'filter', 'find', 'query', 'lookup'],
  ['apply', 'redeem', 'use', 'activate'],
  ['open', 'view', 'show', 'trigger', 'drawer'],
  ['btn', 'button', 'cta', 'action'],
  ['input', 'field', 'box', 'textbox'],
];

const STOP_WORDS = new Set([
  'data',
  'testid',
  'aria',
  'label',
  'the',
  'for',
  'and',
  'to',
  'of',
  'in',
  'on',
  'with',
  'now',
  'your',
]);

export function tokenizeSemanticTerms(raw: string): string[] {
  const expanded = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!expanded) return [];

  const tokens = expanded
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));

  return Array.from(new Set(tokens));
}

function expandWithSynonyms(tokens: string[]): Set<string> {
  const result = new Set(tokens);
  for (const token of tokens) {
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(token)) {
        for (const synonym of group) {
          result.add(synonym);
        }
      }
    }
  }
  return result;
}

function isActionCompatible(action: InteractionAction, candidate: DOMCandidate): number {
  const tag = candidate.tag.toLowerCase();
  const role = (candidate.role ?? '').toLowerCase();

  if (action === 'fill') {
    if (tag === 'input' || tag === 'textarea' || role === 'textbox' || role === 'searchbox') {
      return 0.2;
    }
    return -0.35;
  }

  if (action === 'click') {
    if (tag === 'button' || tag === 'a' || role === 'button' || role === 'link') {
      return 0.15;
    }
    if (tag === 'input' && ['submit', 'button'].includes((candidate.type ?? '').toLowerCase())) {
      return 0.15;
    }
    return -0.15;
  }

  if (action === 'select') {
    return tag === 'select' || role === 'combobox' ? 0.2 : -0.3;
  }

  return 0;
}

/**
 * Deterministic local heuristic provider that works completely offline.
 * Combines token overlap, synonym expansion, attribute weighting, and action-tag compatibility.
 */
export class HeuristicMockProvider implements AIProvider {
  readonly name = 'heuristic-mock';

  async suggestReplacementLocator(request: HealingRequest): Promise<HealingSuggestion | null> {
    if (request.candidates.length === 0) return null;

    const queryText = `${request.failedSelector} ${request.intentDescription ?? ''}`;
    const baseTokens = tokenizeSemanticTerms(queryText);
    const expandedQuery = expandWithSynonyms(baseTokens);

    let bestCandidate: DOMCandidate | null = null;
    let bestScore = 0;
    let matchedTerms: string[] = [];

    for (const candidate of request.candidates) {
      if (!candidate.isVisible) continue;

      const weightedFields: Array<{ text: string; weight: number }> = [
        { text: candidate.testId ?? '', weight: 1.3 },
        { text: candidate.ariaLabel ?? '', weight: 1.25 },
        { text: candidate.id ?? '', weight: 1.2 },
        { text: candidate.text ?? '', weight: 1.2 },
        { text: candidate.placeholder ?? '', weight: 1.1 },
        { text: candidate.name ?? '', weight: 1.0 },
        { text: candidate.classes.join(' '), weight: 0.7 },
      ];

      let rawMatchWeight = 0;
      const candidateMatched = new Set<string>();

      for (const field of weightedFields) {
        const fieldTokens = tokenizeSemanticTerms(field.text);
        for (const token of fieldTokens) {
          if (baseTokens.includes(token)) {
            rawMatchWeight += 1.0 * field.weight;
            candidateMatched.add(token);
          } else if (expandedQuery.has(token)) {
            rawMatchWeight += 0.75 * field.weight;
            candidateMatched.add(token);
          }
        }
      }

      const denominator = Math.max(1.5, baseTokens.length * 1.4);
      const semanticScore = Math.min(0.85, rawMatchWeight / denominator);
      const compatibilityBoost = isActionCompatible(request.action, candidate);
      const totalScore = Math.max(0, Math.min(0.97, semanticScore + compatibilityBoost));

      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestCandidate = candidate;
        matchedTerms = Array.from(candidateMatched);
      }
    }

    if (!bestCandidate || bestScore <= 0.25) {
      return null;
    }

    const roundedConfidence = Number(bestScore.toFixed(2));
    const reasoning =
      matchedTerms.length > 0
        ? `Matched semantic tokens [${matchedTerms.join(', ')}] on <${bestCandidate.tag}> compatible with '${request.action}' action.`
        : `Best structural match on <${bestCandidate.tag}> for '${request.action}' action.`;

    return {
      selector: bestCandidate.recommendedSelector,
      confidence: roundedConfidence,
      reasoning,
      providerName: this.name,
      candidate: bestCandidate,
    };
  }

  async triageFailure(input: FailureTriageInput): Promise<FailureTriageResult> {
    const combined = `${input.errorMessage}\n${input.consoleErrors.join('\n')}\n${input.networkErrors.join('\n')}`.toLowerCase();

    let category: TriageCategory = 'UNKNOWN';
    let likelyCause = 'Unhandled test execution error.';
    let recommendedAction = 'Inspect Playwright trace and DOM snapshot in test-results/.';
    let isFlakyCandidate = false;

    if (combined.includes('500') || combined.includes('gateway') || input.networkErrors.length > 0) {
      category = 'NETWORK_5XX';
      likelyCause = 'Backend API returned a server error (5xx) or failed network request during the user flow.';
      recommendedAction = 'Check backend API logs and verify service health; do not treat this as a locator issue.';
    } else if (combined.includes('expect(') || combined.includes('tohave') || combined.includes('tocontain')) {
      category = 'ASSERTION_FAILURE';
      likelyCause = 'Application rendered and interacted, but actual UI/state value did not match expected assertion.';
      recommendedAction = 'Verify whether product behavior regressed or acceptance criteria changed.';
    } else if (combined.includes('timeout') || combined.includes('waiting for locator')) {
      if (input.healingAttempts > 0) {
        category = 'LOCATOR_DRIFT';
        likelyCause = 'Target element was not found even after self-healing attempts (confidence below threshold or element removed).';
        recommendedAction = 'Inspect updated DOM on the page and update the Page Object locator manually.';
      } else {
        category = 'TIMEOUT_OR_FLAKY';
        likelyCause = 'Element timed out waiting to become visible or actionable.';
        recommendedAction = 'Check for slow async rendering, network latency, or missing wait conditions.';
        isFlakyCandidate = true;
      }
    }

    return {
      category,
      likelyCause,
      recommendedAction,
      isFlakyCandidate,
      providerName: this.name,
    };
  }
}

interface LLMCandidateChoice {
  candidateIndex: number;
  confidence: number;
  reasoning: string;
}

function buildLocatorPrompt(request: HealingRequest): string {
  const compactCandidates = request.candidates.slice(0, 30).map((c) => ({
    index: c.index,
    tag: c.tag,
    role: c.role,
    text: c.text.slice(0, 60),
    id: c.id,
    testId: c.testId,
    ariaLabel: c.ariaLabel,
    name: c.name,
    placeholder: c.placeholder,
    type: c.type,
    recommendedSelector: c.recommendedSelector,
  }));

  return [
    'You are an expert SDET self-healing locator engine.',
    'A Playwright locator failed. Pick the single best replacement from the provided visible DOM candidates.',
    'If NO candidate matches the intent, respond with candidateIndex: -1 and confidence: 0.',
    'Respond ONLY with strict JSON: {"candidateIndex": number, "confidence": number, "reasoning": string}',
    '',
    `Failed selector: ${request.failedSelector}`,
    `Action: ${request.action}`,
    `Intent: ${request.intentDescription ?? 'N/A'}`,
    `Page: ${request.pageTitle} (${request.pageUrl})`,
    `Candidates: ${JSON.stringify(compactCandidates)}`,
  ].join('\n');
}

function parseJSONFromText<T>(raw: string): T | null {
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

export class GeminiProvider implements AIProvider {
  readonly name: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fallback = new HeuristicMockProvider();

  constructor(apiKey: string, model = process.env.GEMINI_MODEL || 'gemini-2.5-flash') {
    this.apiKey = apiKey;
    this.model = model;
    this.name = `gemini:${model}`;
  }

  async suggestReplacementLocator(request: HealingRequest): Promise<HealingSuggestion | null> {
    if (request.candidates.length === 0) return null;
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildLocatorPrompt(request) }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      });

      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const parsed = parseJSONFromText<LLMCandidateChoice>(text);
      if (!parsed || parsed.candidateIndex < 0) return null;

      const candidate = request.candidates.find((c) => c.index === parsed.candidateIndex);
      if (!candidate) return null;

      return {
        selector: candidate.recommendedSelector,
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
        reasoning: parsed.reasoning || 'Selected by Gemini AI.',
        providerName: this.name,
        candidate,
      };
    } catch (err) {
      console.warn(`[${this.name}] Falling back to heuristic-mock: ${String(err)}`);
      return this.fallback.suggestReplacementLocator(request);
    }
  }

  async triageFailure(input: FailureTriageInput): Promise<FailureTriageResult> {
    try {
      const prompt = [
        'Classify this Playwright test failure into JSON:',
        '{"category": "LOCATOR_DRIFT" | "ASSERTION_FAILURE" | "NETWORK_5XX" | "TIMEOUT_OR_FLAKY" | "UNKNOWN", "likelyCause": string, "recommendedAction": string, "isFlakyCandidate": boolean}',
        `Test: ${input.testTitle} (${input.testFile})`,
        `Error: ${input.errorMessage}`,
        `Console Errors: ${JSON.stringify(input.consoleErrors.slice(0, 5))}`,
        `Network Errors: ${JSON.stringify(input.networkErrors.slice(0, 5))}`,
      ].join('\n');

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      });

      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const parsed = parseJSONFromText<Omit<FailureTriageResult, 'providerName'>>(text);
      if (!parsed?.category) return this.fallback.triageFailure(input);

      return { ...parsed, providerName: this.name };
    } catch {
      return this.fallback.triageFailure(input);
    }
  }
}

export class OpenAIProvider implements AIProvider {
  readonly name: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fallback = new HeuristicMockProvider();

  constructor(apiKey: string, model = process.env.OPENAI_MODEL || 'gpt-4o-mini') {
    this.apiKey = apiKey;
    this.model = model;
    this.name = `openai:${model}`;
  }

  async suggestReplacementLocator(request: HealingRequest): Promise<HealingSuggestion | null> {
    if (request.candidates.length === 0) return null;
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: buildLocatorPrompt(request) }],
        }),
      });

      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      const parsed = parseJSONFromText<LLMCandidateChoice>(text);
      if (!parsed || parsed.candidateIndex < 0) return null;

      const candidate = request.candidates.find((c) => c.index === parsed.candidateIndex);
      if (!candidate) return null;

      return {
        selector: candidate.recommendedSelector,
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
        reasoning: parsed.reasoning || 'Selected by OpenAI.',
        providerName: this.name,
        candidate,
      };
    } catch (err) {
      console.warn(`[${this.name}] Falling back to heuristic-mock: ${String(err)}`);
      return this.fallback.suggestReplacementLocator(request);
    }
  }

  async triageFailure(input: FailureTriageInput): Promise<FailureTriageResult> {
    return this.fallback.triageFailure(input);
  }
}

export function createAIProvider(): AIProvider {
  const mode = (process.env.AI_PROVIDER ?? 'mock').toLowerCase();

  if (mode === 'gemini' && process.env.GEMINI_API_KEY) {
    return new GeminiProvider(process.env.GEMINI_API_KEY);
  }
  if (mode === 'openai' && process.env.OPENAI_API_KEY) {
    return new OpenAIProvider(process.env.OPENAI_API_KEY);
  }
  return new HeuristicMockProvider();
}
