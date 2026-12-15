import { test as base } from '@playwright/test';
import { SmartPage } from '../../src/healing/selfHealingLocator.ts';

interface SmartFixtures {
  smartPage: SmartPage;
}

export const test = base.extend<SmartFixtures>({
  smartPage: async ({ page }, use, testInfo) => {
    const networkErrors: string[] = [];

    page.on('response', (response) => {
      if (response.status() >= 500) {
        networkErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });

    const smartPage = new SmartPage(page, { testInfo });
    await use(smartPage);

    testInfo.annotations.push({
      type: 'healing-attempts',
      description: String(smartPage.getHealingAttempts()),
    });

    if (networkErrors.length > 0) {
      await testInfo.attach('network-errors', {
        body: Buffer.from(networkErrors.join('\n'), 'utf-8'),
        contentType: 'text/plain',
      });
    }
  },
});

export { expect } from '@playwright/test';
