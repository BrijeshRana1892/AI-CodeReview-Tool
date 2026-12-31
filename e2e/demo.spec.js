const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');

const API = 'http://127.0.0.1:3101/api';
const posted = async (request) => (await request.get('http://127.0.0.1:3199/__posted')).json();

test('add repo, index it, review a PR, post it, then auto-review by webhook', async ({
  page,
  request,
}) => {
  await page.goto('/repos');
  await page.getByRole('button', { name: 'Add repository' }).click();
  await page.getByLabel('Repository', { exact: true }).fill('https://github.com/acme/widgets');
  await page.getByRole('button', { name: 'Add repo', exact: true }).click();

  await page.getByRole('button', { name: 'index acme/widgets' }).click();
  await expect(page.getByText('index: done')).toBeVisible();
  await expect(page.getByText(/\d+ chunks/)).toBeVisible();

  await page.getByRole('link', { name: 'View PRs' }).click();
  await page.getByRole('link', { name: /Simplify user lookup/ }).click();
  await page.getByRole('button', { name: 'Run review' }).click();

  const panel = page.getByRole('region', { name: 'AI review' });
  await expect(panel.getByText('high risk')).toBeVisible();
  await expect(panel.getByRole('article', { name: /parameterized query/i })).toBeVisible();
  const file = page.getByRole('region', { name: 'diff for src/users.js' });
  await expect(file.getByRole('article', { name: /parameterized query/i })).toBeVisible();

  await panel.getByRole('button', { name: 'Post to GitHub' }).click();
  await expect(panel.getByRole('button', { name: 'Posted to GitHub' })).toBeDisabled();
  const [review] = await posted(request);
  expect(review.comments.map((c) => c.line)).toEqual([4, 5]);

  const body = JSON.stringify({
    action: 'synchronize',
    repository: { full_name: 'acme/widgets' },
    pull_request: { number: 7, head: { sha: 'c0ffee0000000000000000000000000000000001' } },
  });
  const signature = crypto.createHmac('sha256', 'e2e-secret').update(body).digest('hex');
  const res = await request.post(`${API}/webhooks/github`, {
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'pull_request',
      'x-github-delivery': 'e2e-1',
      'x-hub-signature-256': `sha256=${signature}`,
    },
    data: Buffer.from(body),
  });
  expect(res.status()).toBe(202);
  await expect.poll(async () => (await posted(request)).length).toBe(2);

  await page.goto('/');
  await expect(page.getByRole('link', { name: /acme\/widgets #7/ })).toHaveCount(2);
  await expect(page.getByText('offline mock')).toBeVisible();
});

test('settings persist across reloads', async ({ page }) => {
  await page.goto('/settings');
  const toggle = page.getByLabel(/post automatic reviews/i);
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.reload();
  await expect(toggle).not.toBeChecked();
});
