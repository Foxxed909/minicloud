import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('cloud sign-in, protected upload, download and logout against a mock Supabase API', async ({
  page,
}) => {
  test.skip(
    process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://mock.supabase.co',
    'Only for a mock-configured build',
  );
  const uid = crypto.randomUUID();
  const id = crypto.randomUUID();
  let path = '';
  let details: any;
  const failures: string[] = [];
  let loggedOut = false;
  await page.route('https://mock.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const endpoint = url.pathname;
    const respond = (json: unknown) => route.fulfill({ json });
    if (endpoint === '/auth/v1/token')
      return respond({
        user: {
          id: uid,
          role: 'authenticated',
          email: 'test@example.com',
          app_metadata: {},
          user_metadata: {},
        },
        access_token: 'access',
        refresh_token: 'refresh',
        token_type: 'bearer',
        expires_in: 3600,
      });
    if (req.headers().authorization !== 'Bearer access')
      failures.push(endpoint);
    if (endpoint === '/auth/v1/user')
      return respond({
        id: uid,
        email: 'test@example.com',
        role: 'authenticated',
      });
    if (endpoint === '/auth/v1/logout') {
      loggedOut = true;
      return route.fulfill({ status: 204 });
    }
    if (endpoint === '/storage/v1/object/list/minicloud') {
      if (!req.postDataJSON().prefix.startsWith(uid))
        failures.push('wrong prefix');
      return respond(
        path
          ? [
              {
                id,
                name: path.split('/').pop(),
                created_at: new Date().toISOString(),
                metadata: { size: 5, mimetype: 'text/plain' },
              },
            ]
          : [],
      );
    }
    if (endpoint.startsWith('/storage/v1/object/minicloud/' + uid + '/')) {
      if (req.method() === 'POST') {
        path = endpoint;
        return respond({ Id: id, Key: path });
      }
      if (endpoint === path)
        return route.fulfill({ body: 'hello', contentType: 'text/plain' });
    }
    if (endpoint === '/rest/v1/minicloud_items') {
      if (req.method() === 'POST') {
        details = req.postDataJSON();
        return route.fulfill({ status: 201, body: '' });
      }
      return respond([details]);
    }
    failures.push(endpoint);
    return route.abort();
  });
  await page.goto('/');
  await page.getByLabel('Email').fill('test@example.com');
  await page.locator('input[name=password]').fill('example passphrase');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Add your first file')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Add your first file')).toBeVisible();
  await page.getByLabel('Upload files').setInputFiles({
    name: 'hello.txt',
    buffer: Buffer.from('hello'),
    mimeType: 'text/plain',
  });
  await expect(page.getByText('hello.txt', { exact: true })).toBeVisible();
  expect(details.account).toBe(uid);
  expect(details.object_id).toBe(id);
  const downloading = page.waitForEvent('download');
  await page.getByTitle('Download').click();
  expect(await readFile(await (await downloading).path(), 'utf8')).toBe(
    'hello',
  );
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect.poll(() => loggedOut).toBeTruthy();
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.getByLabel('Email').fill('test@example.com');
  await page.locator('input[name=password]').fill('example passphrase');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('hello.txt', { exact: true })).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem('minicloud-cloud-v2-until', '1'),
  );
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem('minicloud-cloud-v2')),
  ).toBeNull();
  expect(failures).toEqual([]);
});

test('first-time cloud setup checks matching passwords and returns to login', async ({
  page,
}) => {
  test.skip(
    process.env.NEXT_PUBLIC_MINICLOUD_SETUP !== 'enabled' ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://mock.supabase.co',
    'Mock setup build only',
  );
  let attempts = 0;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('https://mock.supabase.co/auth/v1/signup**', (route) => {
    expect(new URL(route.request().url()).searchParams.get('redirect_to')).toBe(
      'https://minicloud-nine.vercel.app/',
    );
    attempts++;
    return route.fulfill({
      json: { id: crypto.randomUUID(), email: 'owner@example.com' },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Light mode' }).click();
  await expect(page.getByRole('button', { name: 'Dark mode' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  for (const action of ['Show', 'Hide']) {
    await page
      .getByRole('button', { name: action + ' password', exact: true })
      .click();
    await expect(page.locator('#password')).toHaveAttribute(
      'type',
      action === 'Show' ? 'text' : 'password',
    );
  }
  await page.getByLabel('Email').fill('owner@example.com');
  await page.locator('[name=password]').fill('test password only');
  await page.locator('[name=confirm]').fill('wrong');
  await page.getByText('Send confirmation email').click();
  await expect(page.locator('form [role=alert]')).toContainText(
    'Passwords do not match',
  );
  expect(attempts).toBe(0);
  await page.locator('[name=confirm]').fill('test password only');
  await page.getByText('Send confirmation email').click();
  await expect(page.getByText(/Check your email/)).toBeVisible();
  await expect(page.locator('[name=password]')).toHaveValue('');
  expect(attempts).toBe(1);
  await page.getByRole('button', { name: 'Device', exact: true }).click();
  await expect(page.getByText('Create your vault')).toBeVisible();
});
