import { inflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from 'playwright';

/**
 * What a real browser can measure of WCAG 2.2 AA in the page as it is now: what its markup says (axe), its
 * contrast in both themes, over gradients and pictures too, that the edge of a field can be told, that a
 * keyboard reaches everything a pointer does and shows where it is, going forwards and back, and that no text
 * is lost in a window 320 px wide or with the reader's own spacing.
 *
 * It does not judge what only a person can: whether a name MEANS what the control does, or whether the
 * order of a page makes sense. Nor does it measure an icon alone against its ground, what answers to a press
 * that is not a click (a drag, a double one), whether the arrows of a strip of tabs do anything, or what is
 * hidden on purpose in a narrow window. Those are looked at when the change is reviewed.
 */
export async function accessibilityProblems(page: Page): Promise<string[]> {
  await holdStill(page);
  const problems = [
    ...(await markup(page)),
    ...(await faintEdges(page)),
    ...(await otherTheme(page)),
    ...(await page.evaluate(pointerOnly)),
    ...(await keyboard(page)),
    ...(await roomForText(page)),
  ];
  return [...new Set(problems)];
}

/** A colour half-way through its transition, or a text that has not come in yet, is measured for what it is not. */
async function holdStill(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const still = new CSSStyleSheet();
    // At their end and not without them: what an animation brings in would stay out.
    still.replaceSync(`*, ::before, ::after { transition: none !important; scroll-behavior: auto !important;
      animation-duration: 0s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, still];

    const frame = () => new Promise(requestAnimationFrame);
    const moving = () => [
      ...document.querySelectorAll<HTMLElement>('[style*="opacity"], [style*="transform"]'),
    ];
    const settled = async () => {
      let same = 0;
      for (let was = '', turn = 0; same < 3 && turn < 90; turn++) {
        for (const animation of document.getAnimations())
          if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
        await frame();
        const is = moving()
          .map((el) => el.style.cssText)
          .join();
        same = is === was ? same + 1 : 0;
        was = is;
      }
    };
    await settled();
    // Much of a page may come in as it is scrolled to. Only then: scrolling closes what is open.
    if (moving().some((el) => el.checkVisibility() && getComputedStyle(el).opacity === '0')) {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
        scrollTo(0, y);
        await frame();
        await frame();
      }
      scrollTo(0, 0);
      await settled();
    }
  });
}

type Found = Awaited<ReturnType<AxeBuilder['analyze']>>;

async function markup(page: Page): Promise<string[]> {
  const { violations, incomplete, passes } = await new AxeBuilder({ page })
    // Two that axe only calls good practice: a dialog says which one it is, and no level of heading is skipped.
    .options({ rules: { 'aria-dialog-name': { enabled: true }, 'heading-order': { enabled: true } } })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  if (passes.length === 0) return ['axe found nothing to look at'];
  const problems: string[] = [];
  const isNamed = await page.evaluate(() =>
    [...document.querySelectorAll('h1, [role="heading"][aria-level="1"]')].some((el) => el.checkVisibility())
  );
  if (!isNamed) problems.push('the page has no main heading (h1)');
  for (const rule of violations) {
    for (const node of rule.nodes) {
      const target = String(node.target[0]);
      if (rule.id === 'scrollable-region-focusable' && (await isMovedByControls(page, target))) continue;
      if (rule.id === 'target-size' && (await isLargeOnceScrolledTo(page, target))) continue;
      if (rule.id === 'label-content-name-mismatch' && (await saysWhatItDraws(page, target))) continue;
      if (rule.id === 'aria-hidden-focus' && (await isMenuOpen(page))) continue;
      problems.push(`${rule.id}: ${node.html.slice(0, 160)} — ${node.failureSummary ?? rule.help}`);
    }
  }
  return [...problems, ...(await faintOverPictures(page, incomplete))];
}

/** What an open menu hides behind it cannot be reached as long as the menu holds the keyboard, which the walk tries. */
async function isMenuOpen(page: Page): Promise<boolean> {
  return page.evaluate(() => !!document.activeElement?.closest('[role="menu"]'));
}

/** An open menu is fixed to the window and goes where its button goes: whoever opened it has both in front. */
async function faceMenu(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const opener = [...document.querySelectorAll('[aria-expanded="true"][aria-controls]')].find((el) =>
      document.getElementById(el.getAttribute('aria-controls')!)?.matches('[role="menu"], [role="listbox"]')
    );
    if (!opener) return;
    opener.scrollIntoView({ block: 'center', behavior: 'instant' });
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
  });
}

/** A strip that buttons move needs no stop of its own: they say so with `aria-controls`. */
async function isMovedByControls(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((target) => {
    const id = document.querySelector(target)?.id;
    if (!id) return false;
    return [...document.querySelectorAll<HTMLElement>(`[aria-controls~="${CSS.escape(id)}"]`)].some(
      (control) => control.tabIndex >= 0 && control.checkVisibility()
    );
  }, selector);
}

/** The texts of a drawing are no sentence: each of them is in its name, wherever it is drawn (2.5.3). */
async function saysWhatItDraws(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((target) => {
    const drawing = document.querySelector(target);
    if (!(drawing instanceof SVGElement)) return false;
    const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
    const name = plain(drawing.getAttribute('aria-label') ?? '');
    return [...drawing.querySelectorAll('text')].every((text) =>
      name.includes(plain((text.textContent ?? '').replace(/…$/, '')))
    );
  }, selector);
}

/** A bar fixed to the edge of the screen cuts whatever is passing under it, and the reader scrolls. */
async function isLargeOnceScrolledTo(page: Page, selector: string): Promise<boolean> {
  await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const { violations } = await new AxeBuilder({ page })
    .withRules(['target-size'])
    .include(selector)
    .analyze();
  return violations.length === 0;
}

/** An app that follows the device has a second set of colours, which nobody was looking at. */
async function otherTheme(page: Page): Promise<string[]> {
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  // A page that follows the device with code of its own hears of the change, and draws it, a moment later.
  const turn = async (colorScheme: 'light' | 'dark') => {
    await page.emulateMedia({ colorScheme });
    await page.evaluate(async () => {
      await new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn())));
      // While one picture fades into the next, nothing of the page is there to be found.
      const { activeViewTransition: fade } = document as {
        activeViewTransition?: { finished: Promise<void> };
      };
      await fade?.finished;
    });
  };
  await turn(dark ? 'light' : 'dark');
  const { violations, incomplete } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  const problems = violations.flatMap((rule) =>
    rule.nodes.map((node) => `${rule.id}: ${node.html.slice(0, 160)} — ${node.failureSummary ?? rule.help}`)
  );
  problems.push(...(await faintOverPictures(page, incomplete)), ...(await faintEdges(page)));
  await turn(dark ? 'dark' : 'light');
  return problems;
}

/** Red, green and blue in one number: a window is a million of them, and two are told apart at once. */
type Colour = number;

interface Picture {
  width: number;
  height: number;
  at: (x: number, y: number) => Colour;
}

const mix = (r: number, g: number, b: number): Colour => (r << 16) | (g << 8) | b;
const partsOf = (colour: Colour) => [colour >> 16, (colour >> 8) & 255, colour & 255] as const;

/** The window as it is painted, one pixel of the picture to one of the page. */
async function picture(page: Page): Promise<Picture> {
  const png = await page.screenshot({ scale: 'css' });
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const channels = png[25] === 6 ? 4 : 3;
  const packed: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12)
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT')
      packed.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(packed));
  const row = width * channels;
  const pixels = Buffer.alloc(row * height);
  // Every row of a PNG is written as what it adds to its neighbours, in one of five ways.
  for (let y = 0; y < height; y++) {
    const way = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const here = y * row + x;
      const left = x >= channels ? pixels[here - channels]! : 0;
      const up = y > 0 ? pixels[here - row]! : 0;
      const corner = x >= channels && y > 0 ? pixels[here - row - channels]! : 0;
      let guess = 0;
      if (way === 1) guess = left;
      else if (way === 2) guess = up;
      else if (way === 3) guess = (left + up) >> 1;
      else if (way === 4) {
        const a = Math.abs(up - corner);
        const b = Math.abs(left - corner);
        const c = Math.abs(left + up - 2 * corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      pixels[here] = raw[y * (row + 1) + 1 + x]! + guess;
    }
  }
  return {
    width,
    height,
    at: (x, y) => {
      const here = (y * width + x) * channels;
      return mix(pixels[here]!, pixels[here + 1]!, pixels[here + 2]!);
    },
  };
}

function contrast(one: Colour, other: Colour): number {
  const light = (colour: Colour) => {
    const [r, g, b] = partsOf(colour).map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [a, b] = [light(one), light(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Ink {
  html: string;
  lines: Box[];
  /** Null where the letters are a window to the gradient behind them. */
  colour: [number, number, number, number] | null;
  needed: number;
  onTop: boolean;
  /** Where another text is painted over this one. */
  covers: Box[];
}

/**
 * 1.4.3 where axe cannot say: a text over a gradient, a picture or another box. The page is painted with its
 * letters and without them, and each letter is held against what is really behind it.
 */
async function faintOverPictures(page: Page, unsure: Found['incomplete']): Promise<string[]> {
  const targets = unsure
    .filter((rule) => rule.id === 'color-contrast')
    .flatMap((rule) => rule.nodes.map((node) => String(node.target[0])));
  await page.evaluate((selectors) => {
    // The part of a date that the keyboard is on is painted with the browser's own colours.
    const at = document.activeElement;
    if (at instanceof HTMLInputElement && /^(date|time|month|week|datetime-local)$/.test(at.type)) {
      at.setAttribute('data-a11y-left', '');
      at.blur();
    }
    for (const selector of selectors) document.querySelector(selector)?.setAttribute('data-a11y-ink', 'next');
    // Letters that are a window to a gradient have no colour of their own, and axe says nothing of them.
    for (const el of document.querySelectorAll('body *'))
      if (getComputedStyle(el).backgroundClip === 'text' && el.checkVisibility())
        el.setAttribute('data-a11y-ink', 'next');
    const bare = new CSSStyleSheet();
    bare.replaceSync(`[data-a11y-bare] [data-a11y-ink], [data-a11y-bare] [data-a11y-ink]::placeholder
      { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important }
      [data-a11y-bare] [data-a11y-ink='window'] { background-image: none !important }
      [data-a11y-bare] svg [data-a11y-ink] { fill: transparent !important }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, bare];
  }, targets);

  const problems: string[] = [];
  for (;;) {
    const inks = await page.evaluate(inksInView);
    if (inks === null) break;
    const written = await picture(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-a11y-bare', ''));
    const bare = await picture(page);
    await page.evaluate(() => {
      document.documentElement.removeAttribute('data-a11y-bare');
      document
        .querySelectorAll(`[data-a11y-ink='now'], [data-a11y-ink='window']`)
        .forEach((el) => el.setAttribute('data-a11y-ink', 'read'));
    });
    for (const ink of inks) {
      const ratio = worstOf(ink, written, bare);
      if (ratio !== null && ratio < ink.needed)
        problems.push(
          `color-contrast: ${ink.html} — ${ratio.toFixed(2)} over what is painted behind it, and it needs ${ink.needed}`
        );
    }
  }
  await page.evaluate(() => {
    document.querySelectorAll('[data-a11y-ink]').forEach((el) => el.removeAttribute('data-a11y-ink'));
    const left = document.querySelector<HTMLElement>('[data-a11y-left]');
    left?.removeAttribute('data-a11y-left');
    left?.focus();
  });
  return problems;
}

/** The unread texts now in the window, after bringing the next one to it. Null once every one has been read. */
async function inksInView(): Promise<Ink[] | null> {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const colourOf = (written: string) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = written;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255] as [number, number, number, number];
  };
  const hasParts = (type: string) => /^(date|time|month|week|datetime-local)$/.test(type);
  const linesOf = (el: Element): Box[] => {
    // In an empty field there is nothing to read, unless it says what to write: a date always does.
    const { value, type } = el as HTMLInputElement;
    if (value === '' && el.matches('input, textarea') && !hasParts(type) && !el.hasAttribute('placeholder'))
      return [];
    // A field without its edge, which the browser may paint a little differently in each of the two pictures:
    // beside the few letters of a short answer, those points of a round corner would be the ones that decide.
    if (el.matches('input, textarea, select')) {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const curve =
        0.3 * Math.min(parseFloat(style.borderTopLeftRadius), (right - left) / 2, (bottom - top) / 2);
      const edge = (side: string) => parseFloat(style.getPropertyValue(`border-${side}-width`)) + curve + 1;
      return [
        {
          left: left + edge('left'),
          top: top + edge('top'),
          right: right - edge('right'),
          bottom: bottom - edge('bottom'),
        },
      ];
    }
    const isWindow = getComputedStyle(el).backgroundClip === 'text';
    return (isWindow ? [el] : [...el.childNodes].filter((node) => node.nodeType === 3))
      .filter((node) => node.textContent?.trim())
      .flatMap((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()].map((line) => line.toJSON() as Box);
      });
  };
  const isInside = ({ left, top, right, bottom }: Box) =>
    left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
  const isVeil = (el: Element) => {
    const { width, height } = el.getBoundingClientRect();
    return width >= innerWidth && height >= innerHeight;
  };
  const aboveOf = ({ left, top, right, bottom }: Box) =>
    document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  const isLaidOver = (el: Element) => /fixed|absolute/.test(getComputedStyle(el).position);
  const isOnTop = (el: Element, above: Element | null) =>
    above !== null && (el.contains(above) || above.contains(el));
  // The page goes bare of all of them at once, and the letters of a bar are not those of the text under it.
  const coversOf = (el: Element, lines: Box[]) =>
    [...document.querySelectorAll('[data-a11y-ink]')].flatMap((other) => {
      if (other.contains(el) || el.contains(other)) return [];
      const box = other.getBoundingClientRect();
      const isOver = lines.some((line) => {
        const [left, right] = [Math.max(line.left, box.left), Math.min(line.right, box.right)];
        const [top, bottom] = [Math.max(line.top, box.top), Math.min(line.bottom, box.bottom)];
        if (left >= right || top >= bottom) return false;
        return other.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
      });
      return isOver ? [box.toJSON() as Box] : [];
    });

  // What an open menu is drawn over, its shadow included, is read once the menu has closed. So is what lies
  // under the panel of a button, an account's say, which is no menu by its role.
  const SHADOW = 24;
  const panels = [...document.querySelectorAll('[aria-expanded="true"][aria-controls]')]
    .flatMap((el) => el.getAttribute('aria-controls')!.split(/\s+/))
    .flatMap((id) => document.getElementById(id) ?? [])
    .filter(isLaidOver);
  const menus = [...document.querySelectorAll('[role="menu"], [role="listbox"]')]
    .filter((menu) => [menu, menu.parentElement!].some(isLaidOver))
    .concat(panels)
    .filter((menu) => menu.checkVisibility());
  const isUnderMenu = (el: Element, lines: Box[]) =>
    menus.some((menu) => {
      const box = menu.getBoundingClientRect();
      if (menu.contains(el)) return false;
      return lines.some(
        ({ left, top, right, bottom }) =>
          left < box.right + SHADOW &&
          right > box.left - SHADOW &&
          top < box.bottom + SHADOW &&
          bottom > box.top - SHADOW
      );
    });

  const next = document.querySelector('[data-a11y-ink="next"]');
  if (!next) return null;
  // A reader scrolls to what is past the edge, and to what a bar covers where it is.
  const canBeRead = (el: Element) => {
    const lines = linesOf(el);
    return lines.every(isInside) && (lines.length === 0 || isOnTop(el, aboveOf(lines[0]!)));
  };
  if (!canBeRead(next)) {
    next.scrollIntoView({ block: 'center', inline: 'center' });
    // An open menu goes after its button, a few frames later.
    for (let frame = 0; frame < 5 && menus.length > 0; frame++) await new Promise(requestAnimationFrame);
  }
  const inks: Ink[] = [];
  for (const el of document.querySelectorAll('[data-a11y-ink="next"]')) {
    const lines = linesOf(el);
    const above = lines[0] ? aboveOf(lines[0]) : null;
    const onTop = isOnTop(el, above);
    // What a dialog dims behind it is not there to be read.
    const isDimmed =
      above !== null &&
      !onTop &&
      (above.closest('[aria-modal="true"], dialog[open]') !== null || isVeil(above));
    if (el !== next && !isDimmed && !canBeRead(el)) continue;
    const isEmptyField = (el as HTMLInputElement).value === '' && el.hasAttribute('placeholder');
    const style = getComputedStyle(el, isEmptyField ? '::placeholder' : null);
    // A drawing fills its letters, and measures them in units of its own.
    const isDrawn = el instanceof SVGGraphicsElement;
    const [r, g, b, alpha] = colourOf(isDrawn ? style.fill : style.webkitTextFillColor || style.color);
    let opacity = isDrawn ? Number(style.fillOpacity) : 1;
    for (let node: Element | null = el; node; node = node.parentElement)
      opacity *= Number(getComputedStyle(node).opacity);
    const isWindow = alpha === 0 && getComputedStyle(el).backgroundClip === 'text';
    el.setAttribute('data-a11y-ink', isWindow ? 'window' : 'now');
    if (opacity === 0 || lines.length === 0 || isDimmed || isUnderMenu(el, lines)) continue;
    const unit = isDrawn ? el.getScreenCTM() : null;
    const size = parseFloat(style.fontSize) * (unit ? Math.hypot(unit.a, unit.b) : 1);
    inks.push({
      html: el.outerHTML.replace(/ data-a11y-ink="\w+"/g, '').slice(0, 160),
      lines,
      colour: isWindow ? null : [r, g, b, alpha * opacity],
      needed: size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5,
      onTop,
      covers: coversOf(el, lines),
    });
  }
  return inks;
}

/** The contrast of the letters that have it worst, or null for a text that something else covers. */
function worstOf({ lines, colour, onTop, covers }: Ink, written: Picture, bare: Picture): number | null {
  const isCovered = (x: number, y: number) =>
    covers.some(({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom);
  const letters: number[] = [];
  const everywhere: number[] = [];
  for (const line of lines) {
    // Letters of a gradient change along the line, and only their middle has their whole colour.
    const stretches = new Map<number, number>();
    const right = Math.min(written.width, line.right);
    const bottom = Math.min(written.height, line.bottom);
    for (let y = Math.max(0, Math.ceil(line.top)); y < bottom; y++) {
      for (let x = Math.max(0, Math.ceil(line.left)); x < right; x++) {
        if (isCovered(x, y)) continue;
        const behind = bare.at(x, y);
        const isLetter = written.at(x, y) !== behind;
        if (!colour) {
          if (!isLetter) continue;
          const stretch = Math.floor((x - line.left) / (line.bottom - line.top));
          stretches.set(stretch, Math.max(stretches.get(stretch) ?? 1, contrast(written.at(x, y), behind)));
          continue;
        }
        const [r, g, b, alpha] = colour;
        const [red, green, blue] = partsOf(behind);
        const over = (part: number, under: number) => Math.round(part * alpha + under * (1 - alpha));
        const ratio = contrast(mix(over(r, red), over(g, green), over(b, blue)), behind);
        everywhere.push(ratio);
        if (isLetter) letters.push(ratio);
      }
    }
    letters.push(...stretches.values());
  }
  // Letters of the very colour behind them change nothing when they go: then the whole line is what is read.
  const read = letters.length > 0 ? letters : onTop ? everywhere : [];
  if (read.length === 0) return null;
  return read.sort((a, b) => a - b)[Math.floor(read.length * 0.05)]!;
}

/** What is open over the page, a menu say, goes after it a moment later, and may cover by then what was clear. */
async function untilTheOpenFollows(): Promise<void> {
  if (!document.querySelector('[aria-expanded="true"]')) return;
  const frame = () => new Promise((drawn) => requestAnimationFrame(drawn));
  await frame();
  await frame();
  await new Promise((moved) => setTimeout(moved, 20));
}

/**
 * 1.4.11: where a field is. One whose edge or ground can be made out only by who sees well is not there for
 * the rest. One that is drawn without any is told by the words in it.
 */
async function faintEdges(page: Page): Promise<string[]> {
  const count = await page.evaluate(() => {
    const at = document.activeElement;
    const written =
      'input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="color"], [type="image"], [type="button"], [type="submit"], [type="reset"]), textarea, select';
    // The ring of the keyboard is not the field's own.
    if (at instanceof HTMLElement && at.matches(written)) {
      at.setAttribute('data-a11y-left', '');
      at.blur();
    }
    const fields = [...document.querySelectorAll<HTMLElement>(written)].filter(
      (el) =>
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        el.clientWidth > 1 &&
        !el.matches(':disabled') &&
        !el.closest('[inert]')
    );
    fields.forEach((el, index) => el.setAttribute('data-a11y-field', String(index)));
    return fields.length;
  });
  const problems: string[] = [];
  let seen: Picture | null = null;
  for (let index = 0; index < count; index++) {
    let field = await page.evaluate(placeOfField, index);
    if (field.moved) {
      await page.evaluate(untilTheOpenFollows);
      field = { ...(await page.evaluate(placeOfField, index)), moved: true };
    }
    if (field.moved || !seen) seen = await picture(page);
    if (field.isCovered) continue;
    const drawn = Math.max(1, ...field.boxes.map((box) => edgeContrast(box, seen!)));
    const isDrawn = drawn > 1.05;
    if (isDrawn ? drawn < 3 : !field.hasWords)
      problems.push(
        `the edge of a field cannot be told: ${field.html} — ${drawn.toFixed(2)} against what is around it, and it needs 3`
      );
  }
  await page.evaluate(() => {
    document.querySelectorAll('[data-a11y-field]').forEach((el) => el.removeAttribute('data-a11y-field'));
    const left = document.querySelector<HTMLElement>('[data-a11y-left]');
    left?.removeAttribute('data-a11y-left');
    left?.focus();
  });
  return problems;
}

/** Brings a field to the window, and says which boxes may be drawing it: its own, and those that hold only it. */
function placeOfField(index: number) {
  const field = document.querySelector<HTMLInputElement>(`[data-a11y-field="${index}"]`)!;
  const holders: Element[] = [field];
  for (let el = field.parentElement; el && holders.length < 4; el = el.parentElement) {
    if (el.getBoundingClientRect().height - field.getBoundingClientRect().height > 40) break;
    if (el.querySelectorAll('input:not([type="hidden"]), textarea, select').length > 1) break;
    holders.push(el);
  }
  // All along: what is open over a part of it hides the edge that would tell it.
  const isThere = () => {
    const { left, top, right, bottom } = field.getBoundingClientRect();
    if (left < 0 || right > innerWidth || top < 6 || bottom > innerHeight - 6) return false;
    return [0.2, 0.5, 0.8].every((part) =>
      [top + 2, bottom - 2].every((y) => {
        const above = document.elementFromPoint(left + (right - left) * part, y);
        return above !== null && (holders.at(-1)!.contains(above) || above.contains(field));
      })
    );
  };
  const moved = !isThere();
  if (moved) field.scrollIntoView({ block: 'center', inline: 'center' });
  return {
    html: field.outerHTML.replace(/ data-a11y-(field|left)="\d*"/g, '').slice(0, 160),
    boxes: holders.map((el) => el.getBoundingClientRect().toJSON() as Box),
    hasWords: Boolean(field.value || field.placeholder || field.matches('select')),
    isCovered: !isThere() && field.getBoundingClientRect().height < innerHeight - 12,
    moved,
  };
}

/** How well the top or the foot of a box stands out from what is just past it, where it does so the least. */
function edgeContrast(box: Box, seen: Picture): number {
  const column = (x: number, outside: number, inwards: 1 | -1) => {
    const y = (step: number) => Math.min(seen.height - 1, Math.max(0, outside + step * inwards));
    return Math.max(...[1, 2, 3, 4, 5, 6, 7].map((step) => contrast(seen.at(x, y(step)), seen.at(x, y(0)))));
  };
  const side = (outside: number, inwards: 1 | -1) =>
    Math.min(
      ...[0.2, 0.35, 0.5, 0.65, 0.8].map((part) => {
        const x = Math.round(box.left + (box.right - box.left) * part);
        return column(Math.min(seen.width - 1, Math.max(0, x)), outside, inwards);
      })
    );
  return Math.max(side(Math.floor(box.top) - 4, 1), side(Math.ceil(box.bottom) + 3, -1));
}

/** 2.1.1: what answers to a pointer and no key can reach. */
function pointerOnly(): string[] {
  const control =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="slider"], [role="textbox"], [role="combobox"]';
  // One stop for the whole of it, and the arrows inside.
  const movedByArrows =
    '[role="tablist"], [role="menu"], [role="menubar"], [role="listbox"], [role="radiogroup"], [role="toolbar"], [role="grid"], [role="tree"]';
  const isOff = (el: Element) =>
    el.matches(':disabled, [aria-disabled="true"]') || el.closest('[inert]') !== null;
  const nameOf = (el: Element) =>
    `${el.getAttribute('href') ?? ''}|${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim()}`;
  const seen = [...document.querySelectorAll<HTMLElement>('body *')].filter(
    (el) => !(el instanceof SVGElement) && el.checkVisibility({ visibilityProperty: true }) && !isOff(el)
  );
  const reachable = new Set(seen.filter((el) => el.tabIndex >= 0 && el.matches(control)).map(nameOf));
  const answers = (el: HTMLElement): boolean => {
    // React answers for the whole page in one place, and keeps with each element what it was given.
    const given = Object.entries(el).find(([key]) => key.startsWith('__reactProps$'))?.[1] as
      { onClick?: unknown } | undefined;
    // Its own word first: React gives an empty answer of the page's to whatever it was given one for.
    const click = given?.onClick ?? el.onclick;
    if (typeof click !== 'function') return false;
    const code = String(click);
    return !(code.length < 80 && code.includes('stopPropagation'));
  };
  return seen
    .filter((el) => {
      if (el.tabIndex >= 0 || el.isContentEditable || el.closest(movedByArrows)) return false;
      // The veil of what is open, which Escape closes too.
      const { width, height } = el.getBoundingClientRect();
      if (width >= innerWidth && height >= innerHeight) return false;
      if (el.matches(control)) return !reachable.has(nameOf(el));
      if (!answers(el) || el.closest('label')) return false;
      // A key presses the control and never a part of it.
      if (el.closest(control)) return true;
      // A row whose own control does the same.
      return ![...el.querySelectorAll<HTMLElement>(control)].some((inside) => inside.tabIndex >= 0);
    })
    .map((el) => `only a pointer can use ${el.outerHTML.slice(0, 120)}`);
}

/** Where the keyboard is: which control, where it and what is around it are, and whether anything covers it. */
interface Stop {
  id: string | null;
  path: string;
  html: string;
  /** The control, and what draws it when it is a field that cannot be seen. */
  boxes: Box[];
  /** The ring may be drawn by the box around a field. */
  around: { path: string; box: Box }[];
  scrolled: { path: string; left: number; top: number }[];
  state: 'clear' | 'covered' | 'covered by what the reader opened' | 'outside';
  /** An open dialog should have the keyboard, and does not. */
  isBehind: boolean;
  isOff: boolean;
}

/**
 * 2.1.1, 2.1.2, 2.4.3, 2.4.7, 2.4.11 and 1.4.11: an open dialog holds the keyboard, Tab reaches every control,
 * leaves each one, paints which one it is on so that it can be told, and what it is on is not under something
 * else, going forwards and back. A menu that keeps the keyboard is walked with its arrows, and the rest of the
 * page waits.
 */
async function keyboard(page: Page): Promise<string[]> {
  // A pointer left over a menu takes the keyboard to whatever comes to be under it.
  await page.mouse.move(0, 0);
  await faceMenu(page);
  const isMenu = await isHeldByMenu(page);
  const { controls, outside, isDialog } = await page.evaluate((isHeld) => {
    const focusable =
      'a[href], button:enabled, input:enabled:not([type="hidden"]), select:enabled, textarea:enabled, summary, [tabindex]:not([tabindex^="-"])';
    if (isHeld) {
      const items = document
        .activeElement!.closest('[role="menu"]')!
        .querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])');
      items.forEach((el, at) => el.setAttribute('data-a11y-walk', String(at)));
      return { controls: items.length, outside: false, isDialog: false };
    }
    // An open dialog keeps the keyboard inside, and what is behind it is out of reach on purpose.
    const dialog = [...document.querySelectorAll<HTMLElement>('dialog[open], [aria-modal="true"]')]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]'))
      .at(-1);
    const all = [...(dialog ?? document).querySelectorAll<HTMLElement>(focusable)].filter(
      (el) =>
        el.checkVisibility({ visibilityProperty: true }) &&
        !el.closest('[inert]') &&
        el.tabIndex >= 0 &&
        // A group of radios is one stop, whichever of them that is.
        !(el instanceof HTMLInputElement && el.type === 'radio')
    );
    all.forEach((el, at) => el.setAttribute('data-a11y-walk', String(at)));
    // Taking the keyboard out of a dialog would test what nobody can do.
    const outside = dialog !== undefined && !dialog.contains(document.activeElement);
    // It sets off from where the reader is: what closes as the keyboard leaves it has to see it leave.
    if (!dialog) window.scrollTo(0, 0);
    return { controls: all.length, outside, isDialog: dialog !== undefined };
  }, isMenu);

  const problems: string[] = [];
  if (outside) problems.push('a dialog is open and the keyboard is not in it');
  const reached = new Set<string>();
  let ends = 0;
  let stays = 0;
  let isKept = false;
  let last: { stop: Stop; seen: Picture } | null = null;
  const leave = async (to: Stop | null, now: Picture) => {
    if (last?.stop.state !== 'clear' || (await isShown(page, last, to, now))) return;
    // Two stops in the same place, as a card that can be moved and the link it is made of, or a link to skip
    // over what it is drawn on: what tells whether the first is seen is the page with the keyboard on neither.
    if (to && isWithin(last.stop, to) && (await isShownAlone(page, last))) return;
    problems.push(`the keyboard cannot be seen on ${last.stop.html}`);
  };
  for (let step = 0; step < controls * 9 + 10; step++) {
    await page.keyboard.press(!isMenu ? 'Tab' : step === 0 ? 'Home' : 'ArrowDown');
    // The browser moves with Tab at once. What answers to an arrow is code, and it may leave it for a moment later.
    if (isMenu) await page.evaluate(() => new Promise((moved) => setTimeout(moved, 20)));
    else await page.evaluate(untilTheOpenFollows);
    let stop = await page.evaluate(whereTheKeyboardIs);
    if (stop?.state === 'covered') {
      // What closes when the keyboard leaves it takes a moment to go.
      await page.waitForTimeout(500);
      stop = await page.evaluate(whereTheKeyboardIs);
    }
    // What came in with the page is told by its own mark: a control can take the place of the one before it.
    if (stop && last && stop.id === last.stop.id && stop.path === last.stop.path) {
      // A date is one field and several stops. What still has the keyboard after ten keeps it for good.
      if (++stays < 10) continue;
      if (last.stop.state === 'clear' && !(await isShownAlone(page, last)))
        problems.push(`the keyboard cannot be seen on ${last.stop.html}`);
      isKept = true;
      break;
    }
    stays = 0;
    const seen = await picture(page);
    await leave(stop, seen);
    if (!stop) {
      // The end of the page. The walk may have started half-way, where the pointer last was: go round once.
      if (++ends === 2) break;
      last = null;
      continue;
    }
    if (stop.id !== null && reached.has(stop.id)) break;
    if (stop.id !== null) reached.add(stop.id);
    if (stop.state === 'covered') problems.push(`focused under something else: ${stop.html}`);
    if (stop.state === 'outside') problems.push(`focused outside the window: ${stop.html}`);
    if (stop.isBehind) {
      problems.push(`the keyboard leaves the open dialog, and is on ${stop.html}`);
      break;
    }
    last = { stop, seen };
  }
  // A dialog may have one control, and a menu ends in its last option: a page always lets go.
  if (isKept && !isMenu && !isDialog) problems.push(`the keyboard cannot leave ${last?.stop.html}`);

  const missed = await page.evaluate(
    (known) =>
      [...document.querySelectorAll('[data-a11y-walk]')]
        .filter((el) => !known.includes(el.getAttribute('data-a11y-walk')!))
        // A strip of tabs hands the keyboard on to the tab chosen, which is where Tab was seen to stop.
        .filter((el) => {
          (el as HTMLElement).focus();
          const at = document.activeElement;
          return !(at && at !== el && el.contains(at) && at.hasAttribute('data-a11y-met'));
        })
        .map((el) => el.outerHTML.slice(0, 120)),
    [...reached]
  );
  problems.push(...missed.map((html) => `the keyboard never reaches ${html}`));
  if (!isKept && !isMenu) problems.push(...(await wayBack(page, controls)));
  for (const way of isMenu ? ['Tab', 'Shift+Tab'] : []) {
    await page.keyboard.press(way);
    const isBehind = await page.evaluate(
      () => !!document.activeElement?.parentElement?.closest('[aria-hidden="true"]')
    );
    if (!isBehind) continue;
    problems.push('the keyboard leaves an open menu for the page that the menu hides');
    break;
  }
  await page.evaluate(() => {
    for (const mark of ['data-a11y-walk', 'data-a11y-met'])
      document.querySelectorAll(`[${mark}]`).forEach((el) => el.removeAttribute(mark));
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  return problems;
}

/** Whether a menu has the keyboard to itself: it hides the rest of the page meanwhile, or does nothing with Tab. */
async function isHeldByMenu(page: Page): Promise<boolean> {
  const at = await page.evaluateHandle(() => document.activeElement);
  const { isInMenu, isPageHidden } = await at.evaluate((el) => {
    const menu = el?.closest('[role="menu"]');
    const others = [...document.querySelectorAll('a[href], button, input, select, textarea')];
    return {
      isInMenu: Boolean(menu),
      isPageHidden: others.some(
        (other) => !menu?.contains(other) && other.parentElement?.closest('[aria-hidden="true"]')
      ),
    };
  });
  if (!isInMenu || isPageHidden) return isInMenu;
  await page.keyboard.press('Tab');
  return at.evaluate((el) => el === document.activeElement);
}

/** The same path with Shift+Tab: what comes in from the foot is clear of the bar at the top, and going back it is not. */
async function wayBack(page: Page, controls: number): Promise<string[]> {
  const problems: string[] = [];
  const met = new Set<string>();
  let [ends, stays, was] = [0, 0, ''];
  for (let step = 0; step < controls * 9 + 10; step++) {
    await page.keyboard.press('Shift+Tab');
    let stop = await page.evaluate(whereTheKeyboardIs);
    if (stop?.state === 'covered') {
      await page.waitForTimeout(500);
      stop = await page.evaluate(whereTheKeyboardIs);
    }
    if (!stop) {
      if (++ends === 2) break;
      continue;
    }
    const here = stop.id ?? stop.path;
    if (here === was) {
      if (++stays === 10) break;
      continue;
    }
    [stays, was] = [0, here];
    if (met.has(here)) break;
    met.add(here);
    if (stop.state === 'covered') problems.push(`focused under something else, going back: ${stop.html}`);
    if (stop.state === 'outside') problems.push(`focused outside the window, going back: ${stop.html}`);
    if (stop.isBehind) {
      problems.push(`the keyboard leaves the open dialog, going back, and is on ${stop.html}`);
      break;
    }
  }
  return problems;
}

function whereTheKeyboardIs(): Stop | null {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const pathOf = (node: Element): string =>
    node.parentElement
      ? `${pathOf(node.parentElement)}/${[...node.parentElement.children].indexOf(node)}`
      : '';
  const boxOf = (node: Element) => node.getBoundingClientRect().toJSON() as Box;
  const labels = el instanceof HTMLInputElement ? [...(el.labels ?? [])] : [];
  // A field drawn by its label cannot be seen, and what is seen and pressed is the label.
  const isUnseen = el.clientWidth <= 1 || getComputedStyle(el).opacity === '0';
  const drawn = (isUnseen && labels[0]) || el;
  const isStretched = ['::before', '::after'].some(
    (part) => getComputedStyle(el, part).position === 'absolute' && getComputedStyle(el).position === 'static'
  );
  const reachedOver = isStretched && el instanceof HTMLElement && el.offsetParent ? [el.offsetParent] : [];
  // What the reader opened and Escape closes may cover it (2.4.11 says so).
  const openedByReader = (top: Element | null): boolean => {
    for (let node = top; node; node = node.parentElement) {
      if (
        node.id &&
        document.querySelector(`[aria-expanded="true"][aria-controls~="${CSS.escape(node.id)}"]`)
      )
        return true;
      if (/^(menu|listbox)$/.test(node.getAttribute('role') ?? ''))
        return document.querySelector('[aria-expanded="true"]') !== null;
    }
    return false;
  };
  // Of what does not fit in the window, a panel say, the part that is in it.
  const inView = (from: number, to: number, room: number): [number, number] =>
    to - from > room ? [Math.max(from, 0), Math.min(to, room)] : [from, to];
  const tops = [...drawn.getClientRects()]
    .flatMap((box) => {
      const [left, right] = inView(box.left, box.right, innerWidth);
      const [top, bottom] = inView(box.top, box.bottom, innerHeight);
      return [0.1, 0.5, 0.9].flatMap((x) =>
        [0.1, 0.5, 0.9].map((y) => [left + (right - left) * x, top + (bottom - top) * y] as const)
      );
    })
    .filter(([x, y]) => x >= 0 && x < innerWidth && y >= 0 && y < innerHeight)
    .map(([x, y]) => document.elementFromPoint(x, y));
  const state = (): Stop['state'] => {
    if (tops.length === 0) return 'outside';
    if (tops.some((top) => top !== null && (drawn.contains(top) || top.contains(drawn)))) return 'clear';
    return tops.some(openedByReader) ? 'covered by what the reader opened' : 'covered';
  };
  const up: Element[] = [];
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) up.push(node);
  const dialog = [...document.querySelectorAll('dialog:modal, [aria-modal="true"]')]
    .filter((open) => open.checkVisibility({ visibilityProperty: true }) && !open.closest('[inert]'))
    .at(-1);
  el.setAttribute('data-a11y-met', '');
  return {
    id: el.getAttribute('data-a11y-walk'),
    path: pathOf(el),
    html: el.outerHTML.replace(/ data-a11y-(walk|met)="\d*"/g, '').slice(0, 120),
    // A link that reaches over its whole card draws its ring there, however far up the card is.
    boxes: [drawn, ...new Set([el, ...labels, ...reachedOver])].map(boxOf),
    around: up.slice(0, 3).map((node) => ({ path: pathOf(node), box: boxOf(node) })),
    scrolled: [document.documentElement, ...up].map((node) => ({
      path: pathOf(node),
      left: node.scrollLeft,
      top: node.scrollTop,
    })),
    state: state(),
    isBehind: dialog !== undefined && !dialog.contains(el) && !openedByReader(el),
    isOff: el.closest('[aria-disabled="true"]') !== null,
  };
}

/** Whether the keyboard left anything behind when it went: the same place, with it and without it. */
async function isShown(
  page: Page,
  { stop, seen }: { stop: Stop; seen: Picture },
  next: Stop | null,
  now: Picture
): Promise<boolean> {
  const goTo = (places: Stop['scrolled']) =>
    page.evaluate((wanted) => {
      let moved = false;
      for (const { path, left, top } of wanted) {
        const el = path
          .split('/')
          .slice(1)
          .reduce<Element | null>(
            (at, index) => at?.children[Number(index)] ?? null,
            document.documentElement
          );
        if (!el || (el.scrollLeft === left && el.scrollTop === top)) continue;
        el.scrollTo({ left, top, behavior: 'instant' });
        moved = true;
      }
      return moved;
    }, places);

  let without = now;
  let nextBoxes = next?.boxes ?? [];
  if (await goTo(stop.scrolled)) {
    without = await picture(page);
    nextBoxes = (await page.evaluate(whereTheKeyboardIs))?.boxes ?? [];
    if (next) await goTo(next.scrolled);
  }
  // Only what is around this one and not around the next, which shows a ring of its own.
  const around = stop.around.filter(({ path }) => !next?.path.startsWith(`${path}/`)).at(-1);
  const RING = 6;
  const isIn = (boxes: Box[], x: number, y: number) =>
    boxes.some((b) => x >= b.left - RING && x < b.right + RING && y >= b.top - RING && y < b.bottom + RING);
  const places = around ? [...stop.boxes, around.box] : stop.boxes;
  const from = (edge: 'left' | 'top') =>
    Math.max(0, Math.floor(Math.min(...places.map((b) => b[edge])) - RING));
  const to = (edge: 'right' | 'bottom', end: number) =>
    Math.min(end, Math.ceil(Math.max(...places.map((b) => b[edge])) + RING));
  // 1.4.11 lets a control that is switched off be paler, and its ring with it.
  const needed = stop.isOff ? 1.5 : 3;
  let changed = 0;
  for (let y = from('top'); y < to('bottom', seen.height); y++) {
    for (let x = from('left'); x < to('right', seen.width); x++) {
      const [on, off] = [seen.at(x, y), without.at(x, y)];
      if (on === off || !isIn(places, x, y) || isIn(nextBoxes, x, y)) continue;
      if (contrast(on, off) >= needed) changed++;
    }
  }
  const { left, right, top, bottom } = stop.boxes[0]!;
  return changed >= Math.max(12, Math.min(right - left, bottom - top));
}

/** The same, against the page with the keyboard on nothing, which goes back to where it was. */
async function isShownAlone(page: Page, last: { stop: Stop; seen: Picture }): Promise<boolean> {
  const holder = await page.locator(':focus').elementHandle();
  await holder?.evaluate((el) => (el as HTMLElement).blur());
  const shown = await isShown(page, last, null, await picture(page));
  await holder?.evaluate((el) => (el as HTMLElement).focus());
  return shown;
}

function isWithin(one: Stop, other: Stop): boolean {
  const a = one.boxes[0]!;
  return other.boxes.some(
    (b) => a.left > b.left - 12 && a.right < b.right + 12 && a.top > b.top - 12 && a.bottom < b.bottom + 12
  );
}

interface Text {
  words: string;
  html: string;
  state: 'whole' | 'cut' | 'gone';
  /** Wider than the box it is scrolled in, so that every line of it takes scrolling there and back. */
  sideways: boolean;
  /** The words of others it is written on top of. */
  over: string[];
}

/**
 * 1.4.10 and 1.4.12: a window 320 px wide (a phone, and also a 1280 px window at 400 % zoom) and the reader's
 * own spacing for lines, words and letters, each and both at once, lose no text.
 */
async function roomForText(page: Page): Promise<string[]> {
  const problems: string[] = [];
  const asItIs = await page.evaluate(texts);
  const whole = new Set(asItIs.filter(({ state }) => state === 'whole').map(({ words }) => words));
  const over = new Set(asItIs.flatMap((text) => text.over.map((other) => `${text.words}|${other}`)));
  const said = new Set<string>();
  const tell = async (when: string) => {
    const known = problems.length;
    await faceMenu(page);
    for (const text of await page.evaluate(texts)) {
      if (said.has(text.html)) continue;
      const on = text.over.find((other) => !over.has(`${text.words}|${other}`));
      const isLost = text.state === 'cut' || (text.state === 'gone' && whole.has(text.words));
      if (isLost) problems.push(`${when} a text is cut: ${text.html}`);
      else if (text.sideways) problems.push(`${when} a text is wider than where it is read: ${text.html}`);
      else if (on) problems.push(`${when} a text is written over «${on.slice(0, 40)}»: ${text.html}`);
      else continue;
      said.add(text.html);
    }
    // To see it: the page is only like this in here.
    const pictures = process.env.ACCESSIBILITY_PICTURES;
    if (pictures && problems.length > known)
      await page.screenshot({ path: `${pictures}/${Date.now()} ${when}.png`, fullPage: true });
  };
  const giveRoom = (given: boolean) =>
    page.evaluate(async (isGiven) => {
      const known = window as unknown as { a11ySpacing?: CSSStyleSheet };
      known.a11ySpacing ??= new CSSStyleSheet();
      known.a11ySpacing.replaceSync(
        '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }'
      );
      const others = document.adoptedStyleSheets.filter((sheet) => sheet !== known.a11ySpacing);
      document.adoptedStyleSheets = isGiven ? [...others, known.a11ySpacing] : others;
      // What is placed by code of its own, as a menu beside its button, finds its place again a few frames later.
      for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    }, given);

  await tell('as it is,');
  await giveRoom(true);
  await tell("with the reader's own spacing");
  await giveRoom(false);

  const before = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  const wider = await page.evaluate(async () => {
    const sticksOut = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
    // An app that draws itself again for a phone does it a few frames after the window changes.
    for (let frame = 0; frame < 30 && (frame < 5 || sticksOut() > 1); frame++)
      await new Promise(requestAnimationFrame);
    return sticksOut();
  });
  if (wider > 1) problems.push(`at 320 px the page is ${wider} px wider than the window`);
  problems.push(...(await page.evaluate(scrolledBothWays)));
  await tell('at 320 px');
  await giveRoom(true);
  await tell("at 320 px with the reader's own spacing");
  await giveRoom(false);
  if (before) await page.setViewportSize(before);
  return problems;
}

/** What has to be moved to the side to be used, besides up and down. A table or a drawing may be. */
function scrolledBothWays(): string[] {
  return [...document.querySelectorAll<HTMLElement>('body *')]
    .filter((el) => {
      if (el.scrollWidth - el.clientWidth <= 2 || !el.checkVisibility() || el.closest('[inert]'))
        return false;
      const { overflowX, overflowY } = getComputedStyle(el);
      if (!/auto|scroll/.test(overflowX) || el.matches('textarea, pre, table') || el.closest('pre, table'))
        return false;
      if (el.querySelector('table, pre, canvas, [role="img"], [role="application"]')) return false;
      const movesDown = /auto|scroll/.test(overflowY) && el.scrollHeight - el.clientHeight > 2;
      return movesDown || el.matches('main, dialog, [role="dialog"], [role="alertdialog"]');
    })
    .map(
      (el) =>
        `at 320 px it is ${el.scrollWidth - el.clientWidth} px wider than its own box: ${el.outerHTML.slice(0, 120)}`
    );
}

/** Every text of the page and every control without one, and how much of it is left to see. */
function texts(): Text[] {
  const things: { el: HTMLElement; words: string; lines: Box[] }[] = [];
  const isSeen = (el: HTMLElement) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !el.closest('svg, option, textarea, noscript, script, style, [inert]');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { parentElement: el, nodeValue } = walker.currentNode;
    const words = nodeValue?.trim() ?? '';
    if (!words || !el || !isSeen(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    things.push({ el, words, lines: [...range.getClientRects()].map((line) => line.toJSON() as Box) });
  }
  /** Stretched over a card so that the whole of it can be pressed: it hides nothing. */
  const isSheet = (el: HTMLElement) =>
    el.matches('a, button') &&
    !el.firstElementChild &&
    getComputedStyle(el).backgroundImage === 'none' &&
    /^(transparent|.*[,/] ?0\))$/.test(getComputedStyle(el).backgroundColor) &&
    ['::before', '::after'].every((part) => /^(none|normal)$/.test(getComputedStyle(el, part).content));
  for (const el of document.querySelectorAll<HTMLElement>(
    'body :is(a[href], button, input, select, textarea)'
  ))
    if (isSeen(el) && !el.textContent?.trim() && !isSheet(el))
      things.push({
        el,
        words: el.getAttribute('aria-label') ?? el.id,
        lines: [el.getBoundingClientRect().toJSON() as Box],
      });

  const pageCuts = [document.documentElement, document.body].some((el) =>
    /hidden|clip/.test(getComputedStyle(el).overflowX)
  );
  const isStrip = (el: Element) =>
    el.id !== '' && document.querySelector(`[aria-controls~="${CSS.escape(el.id)}"]`) !== null;

  const found = things.flatMap(({ el, words, lines }) => {
    // One pixel is a field that something else draws.
    let left = lines.filter((line) => line.right - line.left > 1 && line.bottom - line.top > 1);
    let [isCut, gone, isSideways] = [false, 0, false];
    /** Where it is painted: a box that hides the end of a text hides it from its neighbours too. */
    let painted = lines;
    const width = (line: Box) => line.right - line.left;
    const height = (line: Box) => line.bottom - line.top;
    /** What is left of each line inside a box that hides the rest. */
    const cut = (box: Box) => {
      left = left.flatMap((line) => {
        const rest = {
          left: Math.max(line.left, box.left),
          right: Math.min(line.right, box.right),
          top: Math.max(line.top, box.top),
          bottom: Math.min(line.bottom, box.bottom),
        };
        if (width(rest) <= 1 || height(rest) <= 1) {
          gone++;
          return [];
        }
        // The box of a letter is bigger than the letter.
        if (width(line) - width(rest) > 2 || height(line) - height(rest) > height(line) * 0.25) isCut = true;
        return [rest];
      });
    };
    let isFixed = false;
    let scroller: Element | null = null;
    for (let at: HTMLElement | null = el; at && at !== document.body && at !== document.documentElement;) {
      const style = getComputedStyle(at);
      // A control without a text is looked at whole, and is not cut by itself.
      const isItself = at === el && !el.textContent?.trim();
      if (!isItself && style.display !== 'inline' && style.display !== 'contents') {
        const border = at.getBoundingClientRect();
        const box = {
          left: border.left + parseFloat(style.borderLeftWidth),
          right: border.right - parseFloat(style.borderRightWidth),
          top: border.top + parseFloat(style.borderTopWidth),
          bottom: border.bottom - parseFloat(style.borderBottomWidth),
        };
        const [x, y] = [style.overflowX, style.overflowY].map((way) => /hidden|clip/.test(way));
        // One pixel is how a text is left for a screen reader, and none is how a panel is folded.
        if ((x && width(box) <= 1) || (y && height(box) <= 1)) return [];
        if (x)
          painted = painted
            .map((line) => ({
              ...line,
              left: Math.max(line.left, box.left),
              right: Math.min(line.right, box.right),
            }))
            .filter((line) => width(line) > 0);
        // A name that ends in an ellipsis says that it goes on.
        const saysSo = style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none';
        const scrolls = (way: string) => /auto|scroll/.test(way);
        if (scrolls(style.overflowX) || scrolls(style.overflowY)) scroller ??= at;
        if (scrolls(style.overflowX) || (x && (saysSo || isStrip(at)))) {
          if (!saysSo && !at.closest('pre, table') && !at.querySelector('table'))
            isSideways ||= left.some((line) => width(line) > width(box) + 2);
          left = left.map((line) => ({ ...line, left: box.left, right: box.right }));
        } else if (x) cut({ ...box, top: -Infinity, bottom: Infinity });
        if (scrolls(style.overflowY) || (y && saysSo))
          left = left.map((line) => ({
            ...line,
            top: Math.max(box.top, Math.min(line.top, box.bottom - height(line))),
            bottom: Math.min(box.bottom, Math.max(line.bottom, box.top + height(line))),
          }));
        else if (y) cut({ ...box, left: -Infinity, right: Infinity });
      }
      if (style.position === 'fixed') isFixed = true;
      if (isFixed) break;
      at = style.position === 'absolute' ? (at.offsetParent as HTMLElement | null) : at.parentElement;
    }
    // Nobody can scroll to the left of a page, nor anywhere inside a window that is fixed.
    cut({
      left: isFixed ? 0 : -scrollX,
      right: isFixed || pageCuts ? innerWidth : Infinity,
      top: isFixed ? 0 : -Infinity,
      bottom: isFixed ? innerHeight : Infinity,
    });
    if (left.length === 0 && gone === 0) return [];
    const state: Text['state'] = left.length === 0 ? 'gone' : isCut || gone > 0 ? 'cut' : 'whole';
    return [{ el, words, lines: painted, scroller, state, sideways: isSideways }];
  });

  // Two texts of one surface: what is above another surface hides it, and is there to be closed or scrolled.
  const layerOf = (el: Element): Element | null => {
    for (let at: Element | null = el; at; at = at.parentElement)
      if (/fixed|sticky/.test(getComputedStyle(at).position)) return at;
    return null;
  };
  const isPainted = (el: Element, until: Element) => {
    for (let at: Element | null = el; at && at !== until; at = at.parentElement) {
      const { backgroundColor, backgroundImage } = getComputedStyle(at);
      if (backgroundImage !== 'none' || !/^(transparent|.*[,/] ?0\))$/.test(backgroundColor)) return true;
    }
    return false;
  };
  const isOver = (a: Box, b: Box) => {
    const [w, h] = [
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    ];
    return w > 2 && h > 0.35 * Math.min(a.bottom - a.top, b.bottom - b.top);
  };
  return found.map(({ el, words, lines, scroller, state, sideways }) => ({
    words,
    html: el.outerHTML.slice(0, 120),
    state,
    sideways,
    over: found
      .filter((other) => other.el !== el && other.lines.some((b) => lines.some((a) => isOver(a, b))))
      .filter((other) => {
        let both: Element = el;
        while (!both.contains(other.el)) both = both.parentElement!;
        return (
          both !== el &&
          both !== other.el &&
          layerOf(el) === layerOf(other.el) &&
          scroller === other.scroller &&
          !isPainted(el, both) &&
          !isPainted(other.el, both)
        );
      })
      .map((other) => other.words),
  }));
}
