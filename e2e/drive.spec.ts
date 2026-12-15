import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const pass = 'test passphrase only';
async function create(page: Page) {
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Device', exact: true })
    .click({ timeout: 500 })
    .catch(() => {});
  await page.locator('[name=password]').fill(pass);
  await page.locator('[name=confirm]').fill(pass);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByText('Add your first file')).toBeVisible();
}

test('upload, duplicate detection, edit, trash, download and portable restore', async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await create(page);
  const file = {
    name: 'hello.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello world'),
  };
  await page
    .getByLabel('Upload files')
    .setInputFiles([file, { ...file, name: 'copy.txt' }]);
  await expect(page.getByText(/1 duplicates skipped/)).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
  await page.getByTitle('Star', { exact: true }).click();
  await expect(page.getByTitle('Unstar')).toBeVisible();
  await page.getByTitle('Rename').click();
  await page.getByLabel('File name').fill('new.txt');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Rename' })
    .click();
  await expect(page.getByText('new.txt', { exact: true })).toBeVisible();
  await page.getByTitle('Move', { exact: true }).click();
  await page.getByLabel(/Folder path/).fill('Work/Notes');
  await page.getByRole('dialog').getByRole('button', { name: 'Move' }).click();
  await page.getByRole('button', { name: 'Work/Notes', exact: true }).click();
  await page.getByLabel('Search files').fill('missing');
  await expect(page.getByText('No matches')).toBeVisible();
  await page.getByLabel('Search files').fill('');
  await page.getByTitle('Move to trash').click();
  await page.locator('nav').getByText('Trash').click();
  await page.getByTitle('Restore').click();
  await page.locator('nav').getByText('Starred').click();
  await expect(page.getByText('new.txt', { exact: true })).toBeVisible();
  const save = page.waitForEvent('download');
  await page.getByText('Save backup').click();
  const path = await (await save).path();
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(page.getByText('Unlock your vault')).toBeVisible();
  await page.locator('[name=password]').fill('incorrect');
  await page.getByText('Unlock vault', { exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await page.locator('[name=password]').fill(pass);
  await page.getByText('Unlock vault', { exact: true }).click();
  await expect(page.getByText('new.txt', { exact: true })).toBeVisible();
  const other = await browser.newPage();
  await other.goto('http://127.0.0.1:3111');
  await other.locator('input[accept=".minicloud"]').setInputFiles(path);
  await other.locator('[name=password]').fill(pass);
  await other.getByRole('button', { name: 'Restore backup' }).click();
  const get = other.waitForEvent('download');
  await other.getByTitle('Download').click();
  expect(await readFile(await (await get).path(), 'utf8')).toBe('hello world');
  await other.getByTitle('Move to trash').click();
  await other.locator('nav').getByText('Trash').click();
  await other.getByTitle('Delete forever').click();
  await other
    .getByRole('dialog')
    .getByText('Delete forever', { exact: true })
    .last()
    .click();
  await expect(other.getByText('Trash is empty')).toBeVisible();
  await other.close();
  expect(errors).toEqual([]);
});

test('phone grid, image preview and long filenames fit', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await create(page);
  const buffer = await page.screenshot();
  await page.getByLabel('Upload files').setInputFiles({
    name: 'a'.repeat(140) + '.png',
    mimeType: 'image/png',
    buffer,
  });
  await page.getByTitle('Grid').click();
  await page.locator('article .title').click();
  await expect(page.locator('dialog img')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('offline reload can reopen encrypted data without caching files', async ({
  page,
  context,
}) => {
  await create(page);
  await page.getByLabel('Upload files').setInputFiles({
    name: 'offline.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('offline data'),
  });
  await expect(page.getByText('offline.txt')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const paths = await page.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (k) =>
        (await (await caches.open(k)).keys()).map(
          (r) => new URL(r.url).pathname,
        ),
      ),
    ),
  );
  expect(
    paths
      .flat()
      .every(
        (path) =>
          path.startsWith('/_next/static/') ||
          ['/', '/manifest.webmanifest', '/icon.svg'].includes(path),
      ),
  ).toBeTruthy();
  await context.setOffline(true);
  await page.reload();
  await page.locator('[name=password]').fill(pass);
  await page.getByText('Unlock vault', { exact: true }).click();
  await expect(page.getByText('offline.txt')).toBeVisible();
});

test('phone drive keeps upload accessible, collapses actions and switches themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 716 });
  await create(page);
  await expect(page.locator('.tools')).toHaveCount(0);
  await expect(page.locator('.launch')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('navigation')).toBeInViewport({ ratio: 1 });
  const color = () =>
    page
      .locator('.shell')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  const night = await color();
  await page.getByRole('button', { name: 'Light mode' }).click();
  expect(await color()).not.toEqual(night);
  await page.getByRole('button', { name: 'Dark mode' }).click();
  expect(await color()).toEqual(night);
  const picker = page.waitForEvent('filechooser');
  await page.locator('.launch').click();
  await (
    await picker
  ).setFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('mobile'),
  });
  await expect(page.locator('.actions')).toBeHidden();
  await page.getByRole('button', { name: 'Actions for notes.txt' }).click();
  await page.getByTitle('Star', { exact: true }).click();
  await expect(page.locator('.actions')).toBeHidden();
  await page.locator('nav').getByText('Starred').click();
  await expect(page.getByText('notes.txt', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
