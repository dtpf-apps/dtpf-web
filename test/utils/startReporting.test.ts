import { readFileSync } from 'node:fs';
import path from 'node:path';
import { build, type PluginOption, type Rolldown } from 'vite';
import { initErrorTracking } from '../../src/utils/errorTracking';
import site from '../../vite.config';

vi.mock('../../src/utils/errorTracking', () => ({ initErrorTracking: vi.fn() }));

/** The files an ES module asks for, in the order the browser runs them. */
const importsOf = (code: string) =>
  [...code.matchAll(/^import(?:[^'"]*from)?\s*['"]([^'"]+)['"]/gm)].map(([, file]) => file);

describe('what turns the reports on', () => {
  it('is the first thing the site asks for, and gives them their address', async () => {
    expect(importsOf(readFileSync('src/main.tsx', 'utf8'))[0]).toBe('utils/startReporting');

    await import('../../src/utils/startReporting');
    expect(initErrorTracking).toHaveBeenCalledExactlyOnceWith('/api/v1/client-errors');
  });

  // Only a build can tell: there the site is several files, and one that runs before this one can break
  // the page in silence.
  it('runs before every other file of the built site', async () => {
    const plugins = (site.plugins as PluginOption[])
      .flat()
      // They write to disk, whatever the build is asked.
      .filter((plugin) => !/^(vite-plugin-pwa|manifest-env-name)/.test((plugin as { name: string }).name));
    const result = await build({
      ...site,
      configFile: false,
      root: path.resolve(import.meta.dirname, '../..'),
      plugins,
      logLevel: 'silent',
      build: { ...site.build, write: false, minify: false },
    });
    const { output } = result as Rolldown.RolldownOutput;
    const chunks = output.filter((file): file is Rolldown.OutputChunk => file.type === 'chunk');
    // The bundler's own helpers hold nothing of the site.
    const ours = (code: string) => importsOf(code).filter((file) => !file.includes('/rolldown-runtime-'));

    const entry = chunks.find((file) => file.isEntry)!;
    const reporting = chunks.find((file) => file.name === 'reporting')!;
    expect(ours(entry.code)[0]).toBe(`./${path.basename(reporting.fileName)}`);
    expect(ours(reporting.code)).toEqual([]);
  });
});
