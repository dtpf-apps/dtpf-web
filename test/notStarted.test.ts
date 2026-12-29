import { readFileSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';

// In a real browser, because the message is the page's own markup and style: no code of ours takes part.
const SITE = 'https://dtpf.built.test';
const html = readFileSync('index.html', 'utf8');
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

it('a page whose code never arrives says so after ten seconds, and asks for what tells the server', async () => {
  const page = await browser.newPage();
  const told: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/client-errors/')) told.push(new URL(request.url()).pathname);
  });
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: html })
      : route.abort()
  );
  await page.goto(SITE);

  const message = page.getByRole('heading', { name: 'La página no ha terminado de cargar' });
  expect(await message.isVisible(), 'not at once: most pages are only slow').toBe(false);
  expect(told).toEqual([]);

  await message.waitFor({ timeout: 12_000 });
  await expect.poll(() => told).toEqual(['/api/v1/client-errors/not-started']);
  expect(await page.getByRole('link', { name: 'Load it again' }).isVisible()).toBe(true);
}, 30_000);

it('names no picture in its style: WebKit would ask for it at once, on every visit', () => {
  expect(html).not.toMatch(/url\(/);
});
