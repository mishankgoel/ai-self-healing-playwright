import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HeuristicMockProvider, tokenizeSemanticTerms } from '../../src/ai/provider.ts';
import { HealingCache } from '../../src/healing/healingCache.ts';
import { renderHealingPatchMarkdown } from '../../src/triage/failureAnalyzer.ts';
import type { DOMCandidate } from '../../src/types.ts';

const V2_CANDIDATES: DOMCandidate[] = [
  {
    index: 0,
    tag: 'button',
    role: null,
    text: 'Shopping Bag (0)',
    id: 'bag-drawer-trigger',
    testId: 'view-bag-button',
    ariaLabel: 'Open shopping bag',
    name: null,
    placeholder: null,
    type: 'button',
    classes: ['secondary'],
    recommendedSelector: '[data-testid="view-bag-button"]',
    isVisible: true,
  },
  {
    index: 1,
    tag: 'input',
    role: null,
    text: '',
    id: 'catalog-filter',
    testId: 'catalog-search-box',
    ariaLabel: 'Search catalog products',
    name: 'catalogQuery',
    placeholder: 'Search catalog products...',
    type: 'search',
    classes: [],
    recommendedSelector: '[data-testid="catalog-search-box"]',
    isVisible: true,
  },
  {
    index: 2,
    tag: 'input',
    role: null,
    text: '',
    id: 'voucher-input',
    testId: 'voucher-code-field',
    ariaLabel: 'Discount voucher code',
    name: 'discountCode',
    placeholder: 'Enter voucher code',
    type: 'text',
    classes: [],
    recommendedSelector: '[data-testid="voucher-code-field"]',
    isVisible: true,
  },
  {
    index: 3,
    tag: 'button',
    role: null,
    text: 'Place Order',
    id: 'complete-order-cta',
    testId: 'submit-order-button',
    ariaLabel: 'Complete and place order',
    name: null,
    placeholder: null,
    type: 'button',
    classes: [],
    recommendedSelector: '[data-testid="submit-order-button"]',
    isVisible: true,
  },
  {
    index: 4,
    tag: 'button',
    role: null,
    text: 'Hidden Legacy Action',
    id: 'hidden-btn',
    testId: 'hidden-btn',
    ariaLabel: 'Hidden button',
    name: null,
    placeholder: null,
    type: 'button',
    classes: [],
    recommendedSelector: '[data-testid="hidden-btn"]',
    isVisible: false,
  },
];

describe('tokenizeSemanticTerms', () => {
  it('splits camelCase, kebab-case, and CSS symbols cleanly', () => {
    expect(tokenizeSemanticTerms('#addToCart-btn[data-testid="promo_code"]')).toEqual([
      'add',
      'cart',
      'btn',
      'promo',
      'code',
    ]);
  });
});

describe('HeuristicMockProvider', () => {
  const provider = new HeuristicMockProvider();

  it('heals refactored cart button via synonym & semantic matching', async () => {
    const suggestion = await provider.suggestReplacementLocator({
      failedSelector: '#cart-link',
      intentDescription: 'Open shopping cart button in header',
      action: 'click',
      pageUrl: 'http://127.0.0.1:4173/?ui=v2',
      pageTitle: 'NovaTech Store (V2)',
      candidates: V2_CANDIDATES,
    });

    expect(suggestion).not.toBeNull();
    expect(suggestion?.selector).toBe('[data-testid="view-bag-button"]');
    expect(suggestion?.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it('heals promo input to voucher field and respects input tag compatibility', async () => {
    const suggestion = await provider.suggestReplacementLocator({
      failedSelector: '#promo-code',
      intentDescription: 'Promo or voucher discount code input field',
      action: 'fill',
      pageUrl: 'http://127.0.0.1:4173/?ui=v2',
      pageTitle: 'NovaTech Store (V2)',
      candidates: V2_CANDIDATES,
    });

    expect(suggestion).not.toBeNull();
    expect(suggestion?.selector).toBe('[data-testid="voucher-code-field"]');
    expect(suggestion?.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it('never suggests invisible elements even if attributes match', async () => {
    const suggestion = await provider.suggestReplacementLocator({
      failedSelector: '#hidden-btn',
      intentDescription: 'Hidden Legacy Action button',
      action: 'click',
      pageUrl: 'http://127.0.0.1:4173/',
      pageTitle: 'NovaTech Store',
      candidates: V2_CANDIDATES,
    });

    expect(suggestion?.selector).not.toBe('[data-testid="hidden-btn"]');
  });

  it('classifies network 500 errors separately from locator drift', async () => {
    const result = await provider.triageFailure({
      testTitle: 'checkout',
      testFile: 'tests/e2e/checkout.spec.ts',
      errorMessage: 'Expected Order confirmed, got HTTP 500 Payment gateway timeout',
      consoleErrors: [],
      networkErrors: ['500 POST /api/checkout'],
      healingAttempts: 0,
    });

    expect(result.category).toBe('NETWORK_5XX');
    expect(result.isFlakyCandidate).toBe(false);
  });

  it('classifies failed locator after healing attempts as LOCATOR_DRIFT', async () => {
    const result = await provider.triageFailure({
      testTitle: 'checkout',
      testFile: 'tests/e2e/checkout.spec.ts',
      errorMessage: 'Timeout 1200ms exceeded waiting for locator("#missing")',
      consoleErrors: [],
      networkErrors: [],
      healingAttempts: 2,
    });

    expect(result.category).toBe('LOCATOR_DRIFT');
  });
});

describe('HealingCache & Patch Markdown', () => {
  it('persists healed locators and increments hit counts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'healing-cache-'));
    const cacheFile = path.join(tmpDir, 'healed.json');

    const cache = new HealingCache(cacheFile);
    cache.set({
      originalSelector: '#cart-link',
      healedSelector: '[data-testid="view-bag-button"]',
      confidence: 0.88,
      reasoning: 'Matched bag/cart synonym',
      providerName: 'heuristic-mock',
      pageUrlPattern: 'http://127.0.0.1:4173/',
    });
    cache.incrementHit('#cart-link', 'http://127.0.0.1:4173/');

    const reloaded = new HealingCache(cacheFile);
    const entry = reloaded.get('#cart-link', 'http://127.0.0.1:4173/');
    expect(entry?.healedSelector).toBe('[data-testid="view-bag-button"]');
    expect(entry?.hitCount).toBe(2);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('renders readable diff markdown for healed selectors', () => {
    const md = renderHealingPatchMarkdown([
      {
        timestamp: '2026-12-01T00:00:00.000Z',
        testTitle: 'self-heals refactored v2 UI',
        testFile: 'tests/e2e/checkout.spec.ts',
        originalSelector: '#cart-link',
        healedSelector: '[data-testid="view-bag-button"]',
        confidence: 0.91,
        reasoning: 'Matched shopping bag button',
        providerName: 'heuristic-mock',
        cacheHit: false,
        pageUrl: 'http://127.0.0.1:4173/?ui=v2',
        intentDescription: 'Open shopping cart button',
      },
    ]);

    expect(md).toContain('# Self-Healing Locator Patch Report');
    expect(md).toContain('`- selector: \'#cart-link\'`'.replace(/`/g, ''));
    expect(md).toContain('+ selector: \'[data-testid="view-bag-button"]\'');
  });
});
