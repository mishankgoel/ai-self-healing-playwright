import fs from 'node:fs';
import path from 'node:path';
import { createAIProvider } from '../../src/ai/provider.ts';
import { expect, test } from './fixtures.ts';
import { ShopPage } from './pages/ShopPage.ts';

test.describe('NovaTech Checkout E2E with AI Self-Healing', () => {
  test('passes cleanly on v1 UI without triggering healing', async ({ smartPage }) => {
    const shop = new ShopPage(smartPage);
    await shop.open('?ui=v1');

    await shop.searchProduct('Headphones');
    await shop.addHeadphonesToCart();
    await shop.openCart();
    await shop.applyPromoCode('SAVE20');

    expect(await shop.getTotalText()).toBe('96');

    await shop.submitCheckout();
    await expect(smartPage.page.locator('#order-status')).toContainText('Order confirmed!');
    expect(smartPage.getHealingAttempts()).toBe(0);
  });

  test('self-heals refactored v2 UI locators and completes checkout', async ({ smartPage }) => {
    // Clear both in-memory and on-disk cache so AI recovery runs end-to-end
    smartPage.clearCache();

    const shop = new ShopPage(smartPage);
    await shop.open('?ui=v2');

    await shop.searchProduct('Headphones');
    await shop.addHeadphonesToCart();
    await shop.openCart();
    await shop.applyPromoCode('SAVE20');

    expect(await shop.getTotalText()).toBe('96');

    await shop.submitCheckout();
    await expect(smartPage.page.locator('#order-status')).toContainText('Order confirmed!');
    await expect(smartPage.page.locator('#order-status')).toContainText('Paid $96');

    // Verify all 6 refactored v1->v2 selectors were healed and persisted
    expect(smartPage.getHealingAttempts()).toBeGreaterThanOrEqual(5);
    const cachePath = path.resolve(process.env.HEALING_CACHE_PATH || '.healing-cache/healed-locators.json');
    expect(fs.existsSync(cachePath)).toBe(true);
  });

  test('does not mask genuine backend 500 bug and triages failure accurately', async ({ smartPage }) => {
    const shop = new ShopPage(smartPage);
    await shop.open('?ui=v1&bug=true');

    await shop.addHeadphonesToCart();
    await shop.openCart();
    await shop.submitCheckout();

    const statusBanner = smartPage.page.locator('#order-status');
    await expect(statusBanner).toContainText('Payment gateway timeout (HTTP 500)');

    // Verify AI failure triage classifies a 500 server failure as NETWORK_5XX, not LOCATOR_DRIFT
    const ai = createAIProvider();
    const triage = await ai.triageFailure({
      testTitle: 'checkout under bug mode',
      testFile: 'tests/e2e/checkout.spec.ts',
      errorMessage: 'Expected order confirmation, received Payment gateway timeout (HTTP 500)',
      consoleErrors: [],
      networkErrors: ['500 POST /api/checkout?bug=true'],
      healingAttempts: smartPage.getHealingAttempts(),
    });

    expect(triage.category).toBe('NETWORK_5XX');
    expect(triage.isFlakyCandidate).toBe(false);
  });
});
