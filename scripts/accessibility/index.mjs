import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { buildRoutes } from '../postbuild/routes.mjs';
import { startServer } from '../postbuild/serve.mjs';
import { accessibilityProblems } from './accessibility.ts';
import { FAULTS, SOUND, pageWith } from './accessibility-faults.ts';

// Every page as built, on a phone and on a desktop, in both themes and both languages, and what
// opens on top of a page. Nothing leaves this machine: the API is answered here.
const distDir = resolve('dist');
if (!existsSync(join(distDir, 'index.html'))) {
  console.error('accessibility: dist/index.html not found — run `pnpm build` first');
  process.exit(1);
}

const PHONE = 390;
const DESKTOP = 1180;

const looks = ['dark', 'light'].flatMap((colorScheme) =>
  [PHONE, DESKTOP].map((width) => ({ colorScheme, width }))
);

/** What a visitor opens or gets on top of a page, and what is there once it is open. */
const states = [
  {
    name: 'the menu of a phone',
    path: '/',
    widths: [PHONE],
    open: (page) => page.getByRole('button', { name: 'Abrir menú' }).click(),
    shown: (page) => page.getByRole('dialog'),
  },
  {
    name: 'a screenshot, enlarged',
    path: '/projects/dauth',
    widths: [PHONE, DESKTOP],
    open: (page) => page.locator('section[aria-labelledby="gallery-heading"] button').first().click(),
    shown: (page) => page.getByRole('dialog'),
  },
  {
    name: 'a message that could not be sent',
    path: '/contact',
    widths: [PHONE, DESKTOP],
    open: async (page) => {
      await page.locator('#contact-email').fill('visitor@example.com');
      await page.locator('#contact-message').fill('A message long enough to be sent.');
      await page.locator('#privacy-check').check();
      await page.locator('form button[type="submit"]').click();
    },
    shown: (page) => page.locator('form [role="alert"] p'),
  },
];

const server = await startServer(distDir, readFileSync(join(distDir, 'index.html'), 'utf8'));
const browser = await chromium.launch();
/** @type {Map<string, string[]>} */
const found = new Map();
let looked = 0;

try {
  await provesItself();
  await Promise.all(looks.map(lookAtEverything));
} finally {
  await browser.close();
  server.close();
}

if (found.size > 0) {
  console.error(`accessibility: ${found.size} problem(s) in ${looked} screens:`);
  for (const [problem, where] of found) {
    const more = where.length > 3 ? ` and ${where.length - 3} more` : '';
    console.error(`  - ${problem.replace(/\s+/g, ' ')}\n      ${where.slice(0, 3).join(' · ')}${more}`);
  }
  process.exit(1);
}
console.log(`accessibility ok, ${looked} screens`);

async function lookAtEverything({ colorScheme, width }) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await context.route(
    (url) => url.origin !== server.origin,
    (route) => route.abort()
  );
  await context.route('**/api/**', (route) => route.fulfill({ status: 503, json: { status: 'error' } }));

  const screens = [
    ...buildRoutes().map((route) => ({ name: route.path, path: route.path })),
    ...states.filter((state) => state.widths.includes(width)),
  ];
  for (const screen of screens) {
    const page = await context.newPage();
    await page.goto(server.origin + screen.path);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await seeItAll(page);
    if (screen.open) {
      await screen.open(page);
      await screen.shown(page).waitFor();
      await everythingShown(page);
    }
    for (const problem of await accessibilityProblems(page)) {
      found.set(problem, [...(found.get(problem) ?? []), `${screen.name} (${width} px, ${colorScheme})`]);
    }
    looked += 1;
    await page.close();
  }
  await context.close();
}

/** Much of a page fades in as it is scrolled to, and half-way there its colours are not its own. */
async function seeItAll(page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo({ top: y, behavior: 'instant' });
      await frame();
      await frame();
    }
    scrollTo({ top: 0, behavior: 'instant' });
  });
  await everythingShown(page);
}

/** Fails by running out of time where something never appears, which is a fault of its own. */
async function everythingShown(page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[style*="opacity"]')].every((el) => getComputedStyle(el).opacity === '1')
  );
}

/**
 * A check that finds nothing has to be one that can: it is shown one fault of each kind, which it must
 * see, and what only looks like one, of which it must say nothing.
 */
async function provesItself() {
  const context = await browser.newContext();
  const look = async (what) => {
    const page = await context.newPage();
    await page.setContent(pageWith(what));
    const seen = await accessibilityProblems(page);
    await page.close();
    return seen;
  };
  for (const [name, fault, said] of FAULTS) {
    const seen = await look(fault);
    if (!seen.some((problem) => said.test(problem))) {
      throw new Error(`accessibility: the check does not see ${name}; it says ${JSON.stringify(seen)}`);
    }
  }
  for (const [name, what] of SOUND) {
    const seen = await look(what);
    if (seen.length > 0) throw new Error(`accessibility: ${name} is taken for a fault: ${seen.join(' · ')}`);
  }
  await context.close();
}
