export type InteractionAction = 'click' | 'fill' | 'check' | 'select' | 'read';

export interface DOMCandidate {
  index: number;
  tag: string;
  role: string | null;
  text: string;
  id: string | null;
  testId: string | null;
  ariaLabel: string | null;
  name: string | null;
  placeholder: string | null;
  type: string | null;
  classes: string[];
  recommendedSelector: string;
  isVisible: boolean;
}

export interface HealingRequest {
  failedSelector: string;
  intentDescription?: string;
  action: InteractionAction;
  pageUrl: string;
  pageTitle: string;
  candidates: DOMCandidate[];
}

export interface HealingSuggestion {
  selector: string;
  confidence: number;
  reasoning: string;
  providerName: string;
  candidate?: DOMCandidate;
}

export interface HealingRecord {
  originalSelector: string;
  healedSelector: string;
  confidence: number;
  reasoning: string;
  providerName: string;
  pageUrlPattern: string;
  updatedAt: string;
  hitCount: number;
}

export interface HealingEvent {
  timestamp: string;
  testTitle: string;
  testFile: string;
  originalSelector: string;
  healedSelector: string;
  confidence: number;
  reasoning: string;
  providerName: string;
  cacheHit: boolean;
  pageUrl: string;
  intentDescription?: string;
}

export type TriageCategory =
  | 'LOCATOR_DRIFT'
  | 'ASSERTION_FAILURE'
  | 'NETWORK_5XX'
  | 'TIMEOUT_OR_FLAKY'
  | 'UNKNOWN';

export interface FailureTriageInput {
  testTitle: string;
  testFile: string;
  errorMessage: string;
  errorStack?: string;
  consoleErrors: string[];
  networkErrors: string[];
  healingAttempts: number;
}

export interface FailureTriageResult {
  category: TriageCategory;
  likelyCause: string;
  recommendedAction: string;
  isFlakyCandidate: boolean;
  providerName: string;
}
