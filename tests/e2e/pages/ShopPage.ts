import type { SmartPage } from '../../../src/healing/selfHealingLocator.ts';

/**
 * Page Object targeting NovaTech Store v1 selectors.
 * When tested against UI v2 (refactored DOM), SmartPage automatically heals
 * broken selectors via the configured AI provider and logs patch diffs.
 */
export class ShopPage {
  private readonly smartPage: SmartPage;

  constructor(smartPage: SmartPage) {
    this.smartPage = smartPage;
  }

  async open(query = ''): Promise<void> {
    await this.smartPage.page.goto(`/${query}`);
  }

  async searchProduct(term: string): Promise<void> {
    await this.smartPage
      .locator('#search-input', 'Search products input field')
      .fill(term);
  }

  async addHeadphonesToCart(): Promise<void> {
    await this.smartPage
      .locator('[data-testid="add-to-cart-headphones"]', 'Add Wireless Studio Headphones to cart button')
      .click();
  }

  async openCart(): Promise<void> {
    await this.smartPage
      .locator('#cart-link', 'Open shopping cart button in header')
      .click();
  }

  async applyPromoCode(code: string): Promise<void> {
    await this.smartPage
      .locator('#promo-code', 'Promo or voucher discount code input field')
      .fill(code);
    await this.smartPage
      .locator('#apply-promo-btn', 'Apply promo or voucher button')
      .click();
  }

  async submitCheckout(): Promise<void> {
    await this.smartPage
      .locator('#checkout-submit', 'Checkout or place order submit button')
      .click();
  }

  async getTotalText(): Promise<string> {
    return (await this.smartPage.locator('#total-amount', 'Order total amount').textContent()) ?? '';
  }

  async getOrderStatusText(): Promise<string> {
    return (await this.smartPage.locator('#order-status', 'Order confirmation or error status banner').textContent()) ?? '';
  }
}
