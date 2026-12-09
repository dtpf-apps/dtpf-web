import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const PDF_MIN_BYTES = 10 * 1024;
export const PDF_MARGIN = '12mm';
// A résumé is read on two pages. The page is laid out for the screen, so the print is scaled
// down to fit them; `pdfPagesProblem` fails the build check the day the content outgrows that.
export const PDF_SCALE = 0.9;
export const PDF_MAX_PAGES = 2;

/** `dist`-relative file of the CV in one language; `src/config/site.ts` `cvPdfPath` links to the same name. */
export function cvPdfFile(lang) {
  return `cv/david-pizarro-frick-${lang}.pdf`;
}

/** The routes that are printed: the CV page in each language. */
export function cvRoutes(routes) {
  return routes.filter((route) => route.key === 'cv');
}

/** Why a PDF cannot be trusted, or `null` when it can. A file this small is an empty or error page. */
export function pdfProblem(file, bytes) {
  if (bytes === null) return `missing ${file}`;
  if (bytes < PDF_MIN_BYTES) return `${file} is ${bytes} bytes, under ${PDF_MIN_BYTES}`;
  return null;
}

/** Pages in a PDF, counted from its page objects (`/Type /Page`, never the `/Pages` tree node). */
export function pdfPageCount(buffer) {
  return (buffer.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

/** Why a CV's length cannot be shipped, or `null`: no page at all is a broken print, too many is a résumé nobody reads. */
export function pdfPagesProblem(file, pages) {
  if (pages === 0) return `${file} has no page`;
  if (pages > PDF_MAX_PAGES) return `${file} has ${pages} pages, over ${PDF_MAX_PAGES}`;
  return null;
}

/**
 * Prints one CV route to `dist/cv/…`. Light theme is pinned before any script runs because the
 * print palette is the site's light one and the theme provider reads storage on first render.
 * Resolves to the PDF size in bytes.
 */
export async function renderCvPdf(browser, origin, distDir, route) {
  const context = await browser.newContext();
  try {
    await context.addInitScript(() => localStorage.setItem('dtpf-theme', 'light'));
    const page = await context.newPage();
    // Same as the crawl: no third-party request may delay or alter the document.
    await page.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
    await page.emulateMedia({ media: 'print' });
    await page.goto(`${origin}${route.path}`, { waitUntil: 'load' });
    await page.waitForSelector('h1', { timeout: 15_000 });
    // The route transition fades the page in; printing mid-fade would put translucent text in the file.
    await page.waitForFunction(
      () => {
        for (let el = document.querySelector('h1'); el; el = el.parentElement) {
          if (getComputedStyle(el).opacity !== '1') return false;
        }
        return true;
      },
      undefined,
      { timeout: 5_000 }
    );
    // The faces are same-origin files, so the filter above lets them through; the print still has to
    // wait for them, or the file is set in the fallback font.
    await page.evaluate(() => document.fonts.ready);
    const file = join(distDir, cvPdfFile(route.lang));
    mkdirSync(dirname(file), { recursive: true });
    const pdf = await page.pdf({
      path: file,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      scale: PDF_SCALE,
      margin: { top: PDF_MARGIN, right: PDF_MARGIN, bottom: PDF_MARGIN, left: PDF_MARGIN },
    });
    return pdf.length;
  } finally {
    await context.close();
  }
}
