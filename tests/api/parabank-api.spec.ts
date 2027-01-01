/**
 * parabank-api.spec.ts — ParaBank REST API Tests
 *
 * Uses Playwright's built-in APIRequestContext against the ParaBank REST backend.
 * Base URL: https://parabank.parasoft.com/parabank/services/bank
 *
 * Covers:
 *   - GET accounts for a customer
 *   - GET account balance
 *   - GET transactions for an account
 *   - GET customer profile
 *   - GET invalid account ID error handling
 *
 * Includes retry/backoff for HTTP 429 rate-limiting on the public ParaBank demo server.
 */

import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { allure } from 'allure-playwright';

const API_BASE = 'https://parabank.parasoft.com/parabank/services/bank';
const DEMO_CUSTOMER_ID = '12212';
const AUTH_HEADERS = {
  Accept: 'application/json',
  Authorization: `Basic ${Buffer.from('john:demo').toString('base64')}`
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getWithRetry(
  request: APIRequestContext,
  url: string,
  headers: Record<string, string> = AUTH_HEADERS,
  maxRetries = 4
): Promise<APIResponse> {
  let response = await request.get(url, { headers });
  for (let attempt = 1; attempt <= maxRetries && response.status() === 429; attempt++) {
    const retryAfter = response.headers()['retry-after'];
    const waitMs = retryAfter ? Number(retryAfter) * 1000 : attempt * 4000;
    await sleep(Number.isFinite(waitMs) && waitMs > 0 ? waitMs : attempt * 4000);
    response = await request.get(url, { headers });
  }
  return response;
}

test.describe('ParaBank REST API', () => {
  let cachedAccountId: string | undefined;

  test.beforeEach(async () => {
    await allure.epic('ParaBank Banking Application');
    await allure.feature('REST API');
    // Gentle pacing to avoid triggering rate limits on the shared public demo server
    await sleep(1000);
  });

  test('GET /customers/{id}/accounts returns account list', async ({ request }) => {
    await allure.story('Customer Accounts API');
    await allure.severity('critical');
    await allure.description('Validates the accounts endpoint returns a 200 with a non-empty accounts array.');

    await test.step('Send GET request to customer accounts endpoint', async () => {
      const response = await getWithRetry(request, `${API_BASE}/customers/${DEMO_CUSTOMER_ID}/accounts`);
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
      cachedAccountId = String(body[0].id);
      await allure.attachment('API Response', JSON.stringify(body, null, 2), 'application/json');
    });
  });

  test('GET /accounts/{id} returns account detail with balance', async ({ request }) => {
    await allure.story('Account Balance API');
    await allure.severity('critical');
    await allure.description('Verifies that an individual account endpoint returns balance information.');

    await test.step('Ensure a valid account ID is available', async () => {
      if (!cachedAccountId) {
        const res = await getWithRetry(request, `${API_BASE}/customers/${DEMO_CUSTOMER_ID}/accounts`);
        expect(res.status()).toBe(200);
        const accounts = await res.json();
        cachedAccountId = String(accounts[0].id);
      }
      await allure.parameter('Account ID', cachedAccountId!);
    });

    await test.step('Fetch account detail', async () => {
      const res = await getWithRetry(request, `${API_BASE}/accounts/${cachedAccountId!}`);
      expect(res.status()).toBe(200);
      const account = await res.json();
      expect(account).toHaveProperty('id');
      expect(account).toHaveProperty('balance');
      await allure.attachment('Account Detail', JSON.stringify(account, null, 2), 'application/json');
    });
  });

  test('GET /accounts/{id}/transactions returns transaction list', async ({ request }) => {
    await allure.story('Transaction History API');
    await allure.severity('normal');
    await allure.description('Confirms the transactions endpoint returns a valid response for a known account.');

    await test.step('Ensure a valid account ID is available', async () => {
      if (!cachedAccountId) {
        const res = await getWithRetry(request, `${API_BASE}/customers/${DEMO_CUSTOMER_ID}/accounts`);
        expect(res.status()).toBe(200);
        const accounts = await res.json();
        cachedAccountId = String(accounts[0].id);
      }
    });

    await test.step('Fetch transactions for account', async () => {
      const res = await getWithRetry(request, `${API_BASE}/accounts/${cachedAccountId!}/transactions`);
      // 200 with transactions or 204 no content — both are valid
      expect([200, 204]).toContain(res.status());
    });
  });

  test('GET /customers/{id} returns customer profile', async ({ request }) => {
    await allure.story('Customer Profile API');
    await allure.severity('normal');

    await test.step('Request customer profile', async () => {
      const res = await getWithRetry(request, `${API_BASE}/customers/${DEMO_CUSTOMER_ID}`);
      expect(res.status()).toBe(200);
      const customer = await res.json();
      expect(customer).toHaveProperty('id');
      expect(customer).toHaveProperty('firstName');
    });
  });

  test('GET /accounts/{invalid_id} returns 400 for non-existent account', async ({ request }) => {
    await allure.story('Account Error Handling');
    await allure.severity('normal');
    await allure.description('Verifies that querying a non-existent account ID returns HTTP 400 error.');

    await test.step('Send request with invalid account ID', async () => {
      const res = await getWithRetry(request, `${API_BASE}/accounts/999999999`, { Accept: 'application/json' });
      expect(res.status()).toBe(400);
      const errorText = await res.text();
      expect(errorText).toContain('Could not find account');
      await allure.attachment('Error Response', errorText, 'text/plain');
    });
  });
});
