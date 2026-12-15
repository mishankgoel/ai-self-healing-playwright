import type { Locator, Page, TestInfo } from '@playwright/test';
import { createAIProvider, type AIProvider } from '../ai/provider.ts';
import type { InteractionAction } from '../types.ts';
import { extractDOMCandidates } from './domExtractor.ts';
import { HealingCache, HealingEventLogger } from './healingCache.ts';

export interface SmartPageOptions {
  aiProvider?: AIProvider;
  cache?: HealingCache;
  eventLogger?: HealingEventLogger;
  enabled?: boolean;
  confidenceThreshold?: number;
  probeTimeoutMs?: number;
  testInfo?: TestInfo;
}

function normalizeUrlPattern(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl;
  }
}

export class SmartLocator {
  private readonly page: Page;
  private readonly selector: string;
  private readonly intentDescription?: string;
  private readonly smartPage: SmartPage;

  constructor(smartPage: SmartPage, page: Page, selector: string, intentDescription?: string) {
    this.smartPage = smartPage;
    this.page = page;
    this.selector = selector;
    this.intentDescription = intentDescription;
  }

  async resolve(action: InteractionAction): Promise<Locator> {
    return this.smartPage.resolveLocator(this.selector, action, this.intentDescription);
  }

  async click(): Promise<void> {
    const loc = await this.resolve('click');
    await loc.click();
  }

  async fill(value: string): Promise<void> {
    const loc = await this.resolve('fill');
    await loc.fill(value);
  }

  async textContent(): Promise<string | null> {
    const loc = await this.resolve('read');
    return loc.textContent();
  }

  async isVisible(): Promise<boolean> {
    try {
      const loc = await this.resolve('read');
      return await loc.isVisible();
    } catch {
      return false;
    }
  }

  raw(): Locator {
    return this.page.locator(this.selector);
  }
}

export class SmartPage {
  readonly page: Page;
  private readonly aiProvider: AIProvider;
  private readonly cache: HealingCache;
  private readonly eventLogger: HealingEventLogger;
  private readonly enabled: boolean;
  private readonly confidenceThreshold: number;
  private readonly probeTimeoutMs: number;
  private readonly testInfo?: TestInfo;
  private healingAttempts = 0;

  constructor(page: Page, options: SmartPageOptions = {}) {
    this.page = page;
    this.aiProvider = options.aiProvider ?? createAIProvider();
    this.cache = options.cache ?? new HealingCache();
    this.eventLogger = options.eventLogger ?? new HealingEventLogger();
    this.enabled = options.enabled ?? process.env.HEALING_ENABLED !== 'false';
    this.confidenceThreshold =
      options.confidenceThreshold ?? Number(process.env.HEALING_CONFIDENCE_THRESHOLD ?? '0.70');
    this.probeTimeoutMs = options.probeTimeoutMs ?? 1200;
    this.testInfo = options.testInfo;
  }

  locator(selector: string, intentDescription?: string): SmartLocator {
    return new SmartLocator(this, this.page, selector, intentDescription);
  }

  getHealingAttempts(): number {
    return this.healingAttempts;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private async isSelectorReady(selector: string, timeoutMs: number): Promise<boolean> {
    try {
      await this.page.locator(selector).first().waitFor({ state: 'visible', timeout: timeoutMs });
      return true;
    } catch {
      return false;
    }
  }

  async resolveLocator(
    originalSelector: string,
    action: InteractionAction,
    intentDescription?: string,
  ): Promise<Locator> {
    // 1. Fast path: primary selector is present and visible
    if (await this.isSelectorReady(originalSelector, this.probeTimeoutMs)) {
      return this.page.locator(originalSelector).first();
    }

    if (!this.enabled) {
      return this.page.locator(originalSelector).first();
    }

    const pageUrl = this.page.url();
    const urlPattern = normalizeUrlPattern(pageUrl);
    this.healingAttempts += 1;

    // 2. Check persistent healing cache before invoking AI
    const cached = this.cache.get(originalSelector, urlPattern);
    if (cached && (await this.isSelectorReady(cached.healedSelector, this.probeTimeoutMs))) {
      this.cache.incrementHit(originalSelector, urlPattern);
      this.recordEvent({
        originalSelector,
        healedSelector: cached.healedSelector,
        confidence: cached.confidence,
        reasoning: `[Cache Hit] ${cached.reasoning}`,
        providerName: cached.providerName,
        cacheHit: true,
        pageUrl,
        intentDescription,
      });
      return this.page.locator(cached.healedSelector).first();
    }

    // 3. Extract live DOM candidates and query AI provider
    const candidates = await extractDOMCandidates(this.page);
    const pageTitle = await this.page.title();

    const suggestion = await this.aiProvider.suggestReplacementLocator({
      failedSelector: originalSelector,
      intentDescription,
      action,
      pageUrl,
      pageTitle,
      candidates,
    });

    if (!suggestion) {
      throw new Error(
        `[SelfHealing] No replacement candidate found for "${originalSelector}" (${intentDescription ?? action})`,
      );
    }

    if (suggestion.confidence < this.confidenceThreshold) {
      throw new Error(
        `[SelfHealing] Confidence ${suggestion.confidence} below threshold ${this.confidenceThreshold} for "${originalSelector}" -> "${suggestion.selector}" (${suggestion.reasoning})`,
      );
    }

    // 4. Verify the suggested selector actually resolves to a visible element
    const verified = await this.isSelectorReady(suggestion.selector, this.probeTimeoutMs);
    if (!verified) {
      throw new Error(
        `[SelfHealing] AI suggested "${suggestion.selector}" (conf=${suggestion.confidence}), but element is not visible on page.`,
      );
    }

    // 5. Persist healed selector & emit event for PR patch report
    this.cache.set({
      originalSelector,
      healedSelector: suggestion.selector,
      confidence: suggestion.confidence,
      reasoning: suggestion.reasoning,
      providerName: suggestion.providerName,
      pageUrlPattern: urlPattern,
    });

    this.recordEvent({
      originalSelector,
      healedSelector: suggestion.selector,
      confidence: suggestion.confidence,
      reasoning: suggestion.reasoning,
      providerName: suggestion.providerName,
      cacheHit: false,
      pageUrl,
      intentDescription,
    });

    console.warn(
      `[SelfHealing] Healed "${originalSelector}" -> "${suggestion.selector}" (confidence=${suggestion.confidence}, provider=${suggestion.providerName})`,
    );

    return this.page.locator(suggestion.selector).first();
  }

  private recordEvent(data: {
    originalSelector: string;
    healedSelector: string;
    confidence: number;
    reasoning: string;
    providerName: string;
    cacheHit: boolean;
    pageUrl: string;
    intentDescription?: string;
  }): void {
    this.eventLogger.append({
      timestamp: new Date().toISOString(),
      testTitle: this.testInfo?.title ?? 'unknown-test',
      testFile: this.testInfo?.file ?? 'unknown-file',
      ...data,
    });
  }
}
