/**
 * LoginPage.ts — ParaBank Login Page Object
 *
 * URL: /parabank/index.htm
 * Handles: Login form submission, error message assertions, navigation to register
 */

import { type Locator, type Page } from '@playwright/test';
import { ENV } from '../../utils/env';

export class LoginPage {
  readonly page:           Page;
  readonly usernameInput:  Locator;
  readonly passwordInput:  Locator;
  readonly loginButton:    Locator;
  readonly errorMessage:   Locator;
  readonly registerLink:   Locator;
  readonly forgotLoginLink: Locator;

  constructor(page: Page) {
    this.page           = page;
    this.usernameInput  = page.locator('input[name="username"]');
    this.passwordInput  = page.locator('input[name="password"]');
    this.loginButton    = page.locator('input[value="Log In"]');
    this.errorMessage   = page.locator('.error');
    this.registerLink   = page.locator('a[href*="register"]').first();
    this.forgotLoginLink = page.locator('a[href*="lookup"]');
  }

  /** Navigate to the ParaBank home/login page with retry for transient 429/slow responses. */
  async goto(): Promise<void> {
    const logoutLink = this.page.locator('a[href*="logout"]').first();
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = await this.page.goto(`${ENV.parabank.baseURL}/index.htm`, { waitUntil: 'domcontentloaded' });
      const status = response?.status() ?? 200;

      // If ParaBank rate-limited us, back off before reloading
      if (status === 429 || status >= 500) {
        if (attempt === maxAttempts) {
          throw new Error(`ParaBank returned HTTP ${status} on /index.htm after ${maxAttempts} attempts`);
        }
        await this.page.waitForTimeout(attempt * 10_000);
        continue;
      }

      try {
        await Promise.race([
          this.usernameInput.waitFor({ state: 'visible', timeout: 10_000 }),
          logoutLink.waitFor({ state: 'visible', timeout: 10_000 })
        ]);
        return;
      } catch (err) {
        if (attempt === maxAttempts) throw err;
        await this.page.waitForTimeout(attempt * 8_000);
      }
    }
  }

  /**
   * Fill and submit the login form (skips if already logged in).
   * @param username - ParaBank username
   * @param password - ParaBank password
   */
  async login(username: string, password: string): Promise<void> {
    const logoutLink = this.page.locator('a[href*="logout"]').first();
    if (await logoutLink.isVisible().catch(() => false)) {
      return;
    }
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  }

  /** Login with the default credentials from environment config. */
  async loginWithDefaults(): Promise<void> {
    await this.login(ENV.parabank.username, ENV.parabank.password);
  }

  /** Navigate to the Register page. */
  async clickRegister(): Promise<void> {
    await this.registerLink.click();
  }
}
