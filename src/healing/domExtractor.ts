import type { Page } from '@playwright/test';
import type { DOMCandidate } from '../types.ts';

/**
 * Extracts visible interactive elements from the live DOM into a compact,
 * token-efficient list of candidates with stable recommended selectors.
 */
export async function extractDOMCandidates(page: Page): Promise<DOMCandidate[]> {
  return page.evaluate(() => {
    const selectorQuery = [
      'button',
      'a[href]',
      'input',
      'select',
      'textarea',
      '[role="button"]',
      '[role="link"]',
      '[role="textbox"]',
      '[role="searchbox"]',
      '[data-testid]',
      '[data-action]',
    ].join(', ');

    const nodes = Array.from(document.querySelectorAll(selectorQuery));
    const uniqueNodes = Array.from(new Set(nodes));

    function buildRecommendedSelector(el: Element): string {
      const testId = el.getAttribute('data-testid');
      if (testId) return `[data-testid="${CSS.escape(testId)}"]`;

      const id = el.getAttribute('id');
      if (id) return `#${CSS.escape(id)}`;

      const action = el.getAttribute('data-action');
      if (action) return `[data-action="${CSS.escape(action)}"]`;

      const name = el.getAttribute('name');
      if (name) return `${el.tagName.toLowerCase()}[name="${CSS.escape(name)}"]`;

      const ariaLabel = el.getAttribute('aria-label');
      if (ariaLabel) return `${el.tagName.toLowerCase()}[aria-label="${CSS.escape(ariaLabel)}"]`;

      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
      if (text && text.length <= 40) {
        return `${el.tagName.toLowerCase()}:has-text("${text.replace(/"/g, '\\"')}")`;
      }

      const classes = Array.from(el.classList).slice(0, 2);
      if (classes.length > 0) {
        return `${el.tagName.toLowerCase()}.${classes.map((c) => CSS.escape(c)).join('.')}`;
      }

      return el.tagName.toLowerCase();
    }

    return uniqueNodes.map((el, index) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const isVisible =
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none';

      return {
        index,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role'),
        text: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 120),
        id: el.getAttribute('id'),
        testId: el.getAttribute('data-testid'),
        ariaLabel: el.getAttribute('aria-label'),
        name: el.getAttribute('name'),
        placeholder: el.getAttribute('placeholder'),
        type: el.getAttribute('type'),
        classes: Array.from(el.classList),
        recommendedSelector: buildRecommendedSelector(el),
        isVisible,
      };
    });
  });
}
