import { describe, it, expect } from 'vitest';
import { cvPdfPath } from '../../src/config/site';
import { buildRoutes } from '../../scripts/postbuild/routes.mjs';
import {
  PDF_MAX_PAGES,
  PDF_MIN_BYTES,
  cvPdfFile,
  cvRoutes,
  pdfPageCount,
  pdfPagesProblem,
  pdfProblem,
} from '../../scripts/postbuild/pdf.mjs';

describe('postbuild pdf', () => {
  it('writes the file the CV page links to, in both languages', () => {
    for (const lang of ['es', 'en'] as const) {
      expect(`/${cvPdfFile(lang)}`).toBe(cvPdfPath(lang));
    }
  });

  it('prints exactly the CV route of each language', () => {
    const printed = cvRoutes(buildRoutes());
    expect(printed.map((r: { path: string }) => r.path)).toEqual(['/cv', '/en/cv']);
    expect(printed.map((r: { lang: string }) => r.lang)).toEqual(['es', 'en']);
  });

  it('rejects a missing or tiny PDF and accepts a real one', () => {
    expect(pdfProblem('cv/a.pdf', null)).toMatch(/missing/);
    expect(pdfProblem('cv/a.pdf', PDF_MIN_BYTES - 1)).toMatch(/under/);
    expect(pdfProblem('cv/a.pdf', PDF_MIN_BYTES)).toBeNull();
  });

  it('counts page objects, not the page tree', () => {
    const pdf = (pages: number) =>
      Buffer.from(
        `%PDF-1.4\n1 0 obj << /Type /Pages /Count ${pages} >> endobj\n` +
          Array.from(
            { length: pages },
            (_, i) => `${i + 2} 0 obj << /Type /Page /Parent 1 0 R >> endobj`
          ).join('\n'),
        'latin1'
      );
    expect(pdfPageCount(pdf(0))).toBe(0);
    expect(pdfPageCount(pdf(2))).toBe(2);
    expect(pdfPageCount(pdf(3))).toBe(3);
    expect(pdfPageCount(Buffer.from('<< /Type/Page >>', 'latin1'))).toBe(1);
  });

  it('rejects a CV with no page or longer than two, and accepts one or two', () => {
    expect(pdfPagesProblem('cv/a.pdf', 0)).toMatch(/no page/);
    expect(pdfPagesProblem('cv/a.pdf', 1)).toBeNull();
    expect(pdfPagesProblem('cv/a.pdf', PDF_MAX_PAGES)).toBeNull();
    expect(pdfPagesProblem('cv/a.pdf', PDF_MAX_PAGES + 1)).toMatch(/3 pages, over 2/);
  });
});
