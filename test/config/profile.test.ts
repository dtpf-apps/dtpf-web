import { education, experience, tools } from '../../src/config/profile';
import { en } from '../../src/assets/locale/en';
import { es } from '../../src/assets/locale/es';

const locales: Record<string, Record<string, string>> = { es, en };

function experienceKeys(): string[] {
  return experience.flatMap((entry) => [
    entry.titleKey,
    entry.periodKey,
    ...(entry.orgKey ? [entry.orgKey] : []),
    ...(entry.contextKey ? [entry.contextKey] : []),
    ...(entry.bulletKeys ?? []),
    ...(entry.stages ?? []).flatMap((stage) => [stage.roleKey, stage.periodKey, ...stage.bulletKeys]),
  ]);
}

describe('profile', () => {
  it('references only locale keys that exist, with text, in both languages', () => {
    const keys = [
      ...experienceKeys(),
      ...education.map((item) => item.titleKey),
      ...tools.map((group) => group.titleKey),
    ];
    for (const [lang, locale] of Object.entries(locales)) {
      for (const key of keys) expect(locale[key], `${lang}.${key}`).toBeTruthy();
    }
  });

  it('leaves no experience or education text in the locales that no entry shows', () => {
    const shown = new Set([...experienceKeys(), ...education.map((item) => item.titleKey)]);
    for (const [lang, locale] of Object.entries(locales)) {
      const orphans = Object.keys(locale).filter((key) => /^(exp|edu)_/.test(key) && !shown.has(key));
      expect(orphans, lang).toEqual([]);
    }
  });

  it('gives every entry something to say: a context, bullets or stages', () => {
    for (const entry of experience) {
      const parts =
        (entry.contextKey ? 1 : 0) + (entry.bulletKeys?.length ?? 0) + (entry.stages?.length ?? 0);
      expect(parts, entry.id).toBeGreaterThan(0);
      for (const stage of entry.stages ?? [])
        expect(stage.bulletKeys.length, stage.roleKey).toBeGreaterThan(0);
    }
    expect(new Set(experience.map((entry) => entry.id)).size).toBe(experience.length);
  });

  it('closes the fashion SaaS job in October 2026 and dates Palmira in 2023, as the résumé does', () => {
    expect(es.exp_fashion_period).toBe('Jul 2023 — Oct 2026 · Remoto (Barcelona)');
    expect(en.exp_fashion_period).toBe('Jul 2023 — Oct 2026 · Remote (Barcelona)');
    expect(es.exp_palmira_period).toBe('Feb 2023 — Jun 2023');
    expect(en.exp_palmira_period).toBe('Feb 2023 — Jun 2023');
  });

  it('never lists the same tool twice', () => {
    const items = tools.flatMap((group) => group.items);
    expect(new Set(items).size).toBe(items.length);
  });
});
