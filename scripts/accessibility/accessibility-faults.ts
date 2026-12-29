/** A page with nothing wrong, and room in it for something that is. */
export const pageWith = (what: string): string => `<!doctype html><html lang="en"><title>A page</title>
  <style>body { color: #111; background: #fff; font: 16px sans-serif } :focus-visible { outline: 2px solid #00f }
    a, button { display: inline-block; min-height: 24px; min-width: 24px }
    .unseen { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); border: 0 }
    @keyframes come { from { opacity: 0 } to { opacity: 1 } }</style>
  <main><h1>A page</h1><p><a href="#one">One</a> <button>Two</button> <button>Three</button></p>${what}</main></html>`;

/** A menu that keeps the keyboard: Tab does nothing in it, and the rest of the page is out of reach under a veil. */
const openMenu = (second: string, { holds = true, hides = true } = {}): string => `</main>${
  hides ? '<div style="position:fixed;inset:0"></div>' : ''
}
  <div role="menu" aria-label="Actions" tabindex="-1" style="outline:none;position:fixed;top:200px;left:20px;background:#fff">
    <div role="menuitem" tabindex="-1">Four</div><div role="menuitem" tabindex="-1" ${second}>Five</div><div role="menuitem" tabindex="-1">Six</div></div>
  <script>
    // Piece by piece, as is done where a part of the page has to go on being heard.
    if (${hides}) for (const piece of document.querySelector('main').children) piece.ariaHidden = 'true';
    const menu = document.querySelector('[role=menu]');
    menu.focus();
    menu.onkeydown = (event) => {
      if (event.key !== 'Tab' || ${holds}) event.preventDefault();
      const options = [...menu.children].filter((el) => !el.hasAttribute('data-skipped'));
      const at = options.indexOf(document.activeElement);
      // A moment later, as menus made of code do.
      const goTo = (option) => setTimeout(() => option.focus());
      if (event.key === 'Home') goTo(options[0]);
      if (event.key === 'ArrowDown') goTo(options[Math.min(at + 1, options.length - 1)]);
    };
  </script>`;

/** The menu follows its button, which is far down the page, and is out of sight whenever the button is. */
const openMenuDownThePage = `<div style="height:1600px"></div>
  <button aria-label="Seven" aria-expanded="true" aria-controls="actions">Seven</button><div style="height:1600px"></div>
  ${openMenu('')}<script>
    menu.id = 'actions';
    const opener = document.querySelector('[aria-controls=actions]');
    const follow = () => { menu.style.top = opener.getBoundingClientRect().bottom + 'px'; };
    addEventListener('scroll', follow);
    follow();
  </script>`;

/** What a button opens and is no menu by its role: over the page, as the panel of an account, or in its place in it. */
const openPanel = (place: string): string =>
  `<button aria-label="Seven" aria-expanded="true" aria-controls="panel">Seven</button>
  <div id="panel" style="${place};background:#fff;box-shadow:0 0 16px 4px #0009"><a href="#four">Four</a></div>`;

/** Stops closer together than the bar over them is tall: going back, the browser leaves some of them under it. */
const linksUnderABar = `<div style="position:sticky;top:0;height:70px;background:#fff">A bar</div>${Array.from(
  { length: 60 },
  (_, at) => `<p style="margin:0 0 8px"><a href="#n${at}" style="height:30px">Link ${at}</a></p>`
).join('')}`;

const openDialog = (what: string, how = 'aria-label="Four"') =>
  `<div role="dialog" aria-modal="true" ${how} style="position:fixed;left:20px;bottom:20px;background:#fff">${what}</div>`;

/** One fault of each kind, and what the check has to say of it: a check that finds nothing has to be one that can. */
export const FAULTS: [name: string, fault: string, said: RegExp][] = [
  ['a text too pale', '<p style="color:#aaa">Hard to read</p>', /^color-contrast/],
  [
    'a text too pale over a gradient',
    '<p style="color:#bbb;background:linear-gradient(#fff,#eee)">Hard to read</p>',
    /^color-contrast: <p style="color:#bbb/,
  ],
  [
    'a text too pale beside what a button opens in the page itself',
    `<p style="margin:0;color:#bbb;background:linear-gradient(#fff,#eee)">Hard to read</p>${openPanel('width:200px')}`,
    /^color-contrast: <p style="margin:0;color:#bbb/,
  ],
  [
    'a text of the very colour that is behind it',
    '<p style="color:#eee;background:linear-gradient(#eee,#eee)">Impossible to read</p>',
    /^color-contrast: <p style="color:#eee/,
  ],
  [
    'a name too pale in a drawing',
    '<svg viewBox="0 0 100 40" width="300" role="img" aria-label="A plan"><rect width="100" height="40" fill="#fff"/><text x="5" y="20" font-size="6" fill="#bbb">Hard to read</text></svg>',
    /^color-contrast: <text x="5"/,
  ],
  [
    'letters cut out of a gradient too pale',
    '<p style="font-size:40px;display:inline-block;color:transparent;background:linear-gradient(90deg,#000,#ddd);background-clip:text">Hard to read at its end</p>',
    /^color-contrast: <p style="font-size:40px/,
  ],
  [
    'a text too pale that an animation brings in',
    '<p style="color:#aaa;opacity:0;animation:come 5s 5s forwards">Hard to read</p>',
    /^color-contrast/,
  ],
  ['a button without a name', '<button></button>', /^button-name/],
  [
    'a button that is not called what it says',
    '<button aria-label="Send the form">Save it</button>',
    /^label-content-name-mismatch: <button aria-label="Send/,
  ],
  [
    'a piece of a drawing with a text that its name leaves out',
    '<svg viewBox="0 0 100 40" width="300" role="group" aria-label="A shelf"><g role="button" tabindex="0" aria-label="Shelf 2: box 1"><rect width="100" height="40" fill="#fff"/><text x="5" y="20" font-size="6">1</text><text x="5" y="30" font-size="6">Garden tools</text></g></svg>',
    /^label-content-name-mismatch: <g role="button"/,
  ],
  ['a page wider than a phone', '<div style="width:700px">Wide</div>', /^at 320 px the page is \d+ px wider/],
  [
    'a text that a page too narrow for it hides',
    '<style>html { overflow-x: clip }</style><p style="width:500px">A line long enough to go on past a window as narrow as this one</p>',
    /^at 320 px a text is cut: <p style="width:500px/,
  ],
  [
    'a text cut by its own box in a narrow window',
    '<div style="overflow:hidden"><p style="width:500px">A line long enough to go on past a window as narrow as this one</p></div>',
    /^at 320 px a text is cut: <p style="width:500px/,
  ],
  [
    'a text that takes scrolling sideways to be read',
    '<div style="overflow-x:auto" tabindex="0"><p style="width:500px">A line long enough to go on past a window as narrow as this one</p></div>',
    /^at 320 px a text is wider than where it is read: <p style="width:500px/,
  ],
  [
    'a text cut once its lines have room',
    '<p style="height:18px;overflow:hidden;line-height:1.1;width:200px">Two lines of it</p><p style="height:20px;overflow:hidden;line-height:1.1;width:114px">Fits in a line</p>',
    /^with the reader's own spacing a text is cut: <p style="height:20px/,
  ],
  [
    'a text cut inside a box that is not its own',
    '<div style="height:20px;overflow:hidden;width:114px"><span>Fits in a line</span></div>',
    /^with the reader's own spacing a text is cut: <span>Fits/,
  ],
  [
    'a badge cut at both sides',
    '<div style="position:relative;overflow:hidden;width:100px;height:60px"><b style="position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap">Ready to send</b></div>',
    /a text is cut: <b style="position:absolute/,
  ],
  [
    'a text that ends up over the next one',
    '<div style="height:18px;width:114px">Fits in a line</div><div>What comes next</div>',
    /^with the reader's own spacing a text is written over «/,
  ],
  [
    'a control that does not show the keyboard is on it',
    '<button style="outline:none">Four</button>',
    /^the keyboard cannot be seen on <button style="outline:none/,
  ],
  [
    'a control whose ring has no style',
    '<button style="outline-style:none">Four</button>',
    /^the keyboard cannot be seen on <button style="outline-style/,
  ],
  [
    'a control whose ring is transparent',
    '<button style="outline-color:transparent">Four</button>',
    /^the keyboard cannot be seen on <button style="outline-color/,
  ],
  [
    'a control whose ring is of the colour behind it',
    '<button style="outline-color:#fff;outline-offset:2px">Four</button>',
    /^the keyboard cannot be seen on <button style="outline-color:#fff/,
  ],
  [
    'a control whose ring can hardly be told from what is behind it',
    '<button style="outline-color:#ddd;outline-offset:2px">Four</button>',
    /^the keyboard cannot be seen on <button style="outline-color:#ddd/,
  ],
  [
    'a control that cannot be seen',
    '<button style="opacity:0">Four</button>',
    /^the keyboard cannot be seen on <button style="opacity:0/,
  ],
  [
    'a control out of the window',
    '<a href="#four" style="position:fixed;left:-300px;top:0">Four</a>',
    /^focused outside the window: <a href="#four"/,
  ],
  [
    'a field drawn by its label, when only the hidden field shows it',
    '<label><input type="radio" class="unseen"><b>Four</b></label>',
    /^the keyboard cannot be seen on <input/,
  ],
  [
    'a hidden field that the keyboard stops at and nothing draws',
    '<input type="file" aria-label="Four" class="unseen">',
    /^the keyboard cannot be seen on <input type="file"/,
  ],
  [
    'a card that can be moved and has no ring, unlike the link it is made of',
    '<div tabindex="0" role="group" aria-label="Four" style="outline:none"><a href="#four" style="display:block">Four</a></div>',
    /^the keyboard cannot be seen on <div tabindex="0"/,
  ],
  [
    'a control under something else',
    '<button>Four</button><div style="position:fixed;inset:0;background:#fff">Over it</div>',
    /^focused under something else/,
  ],
  [
    'a control under a notice nobody opened',
    '<button>Four</button><div role="dialog" aria-label="News" style="position:fixed;inset:0;background:#fff">Over it</div>',
    /^focused under something else/,
  ],
  [
    'a control that gives the keyboard away',
    '<button onfocus="this.blur()">Four</button>',
    /^the keyboard never reaches <button onfocus/,
  ],
  [
    'a control that never lets go',
    '<input aria-label="Four" onkeydown="event.preventDefault()"><button id="after">Five</button>',
    /^the keyboard never reaches <button id="after"/,
  ],
  [
    'a box that only a pointer can press',
    '<div onclick="this.remove()">Four</div>',
    /^only a pointer can use <div onclick/,
  ],
  ['a button in name only', '<div role="button">Four</div>', /^only a pointer can use <div role="button"/],
  [
    'a button left out of the order',
    '<button tabindex="-1">Four</button>',
    /^only a pointer can use <button tabindex/,
  ],
  [
    'an option of an open menu that does not show the keyboard',
    openMenu('style="outline:none"'),
    /^the keyboard cannot be seen on <div role="menuitem" tabindex="-1" style/,
  ],
  [
    'an option of an open menu that the arrows skip',
    openMenu('data-skipped'),
    /^the keyboard never reaches <div role="menuitem" tabindex="-1" data-skipped/,
  ],
  [
    'an open menu that lets the keyboard out to the page it hides',
    openMenu('', { holds: false }),
    /^the keyboard leaves an open menu for the page that the menu hides$/,
  ],
  [
    'a strip that hands the keyboard on to nobody',
    '<div role="group" aria-label="Views" tabindex="0" onfocus="this.blur()"><button>Four</button></div>',
    /^the keyboard never reaches <div role="group" aria-label="Views"/,
  ],
  [
    'a control that ends up under a bar only on the way back',
    linksUnderABar,
    /^focused under something else, going back: <a href="#n/,
  ],
  [
    'a dialog without a veil that lets the keyboard out',
    openDialog('<button autofocus>Five</button>'),
    /^the keyboard leaves the open dialog/,
  ],
  [
    'the last control, that never lets go',
    '<button onkeydown="event.preventDefault()">Four</button>',
    /^the keyboard cannot leave <button onkeydown/,
  ],
  [
    'a dialog that does not say which one it is',
    openDialog('<button autofocus>Five</button>', ''),
    /^aria-dialog-name/,
  ],
  ['a heading two levels under the one before it', '<h3>Four</h3>', /^heading-order: <h3>Four/],
  [
    'a page without a main heading',
    '<script>document.querySelector("h1").outerHTML = "<h2>A page</h2>"</script>',
    /^the page has no main heading/,
  ],
  [
    'a part of a button that does something of its own',
    '<button>Four <span onclick="this.remove()">×</span></button>',
    /^only a pointer can use <span onclick/,
  ],
  [
    'a field with an edge too pale',
    '<input aria-label="Four" placeholder="Four" style="border:1px solid #ccc;background:#fff">',
    /^the edge of a field cannot be told: <input aria-label="Four"/,
  ],
  [
    'a field whose edge is too pale in the other theme alone',
    '<style>:root { color-scheme: light dark } input { border: 1px solid #767676; background: #fff } @media (prefers-color-scheme: dark) { body { background: #111; color: #eee } a { color: #9cf } input { border-color: #333; background: #111; color: #eee } }</style><input aria-label="Four">',
    /^the edge of a field cannot be told: <input aria-label="Four"/,
  ],
  [
    'a field that nothing draws and nothing is written in',
    '<input aria-label="Four" style="border:0;background:#fff">',
    /^the edge of a field cannot be told: <input aria-label="Four"/,
  ],
  [
    'a dialog that has to be moved to the side to be used',
    '<div role="dialog" aria-modal="true" aria-label="Four" style="position:fixed;inset:20px;overflow:auto;background:#fff"><div style="width:500px;text-align:right"><button autofocus onkeydown="event.key === \'Tab\' && event.preventDefault()">Five</button></div></div>',
    /^at 320 px it is \d+ px wider than its own box: <div role="dialog"/,
  ],
];

/** What looks like one of those faults and is not. */
export const SOUND: [name: string, what: string][] = [
  ['nothing wrong', ''],
  ['a date, and what comes after it', '<input type="datetime-local" aria-label="Four"><button>Five</button>'],
  [
    'a date that opens with the keyboard on it',
    '<p style="background:linear-gradient(#fff,#eee)"><input type="date" autofocus aria-label="Four" style="background:none;color:#111"></p>',
  ],
  [
    'an empty field with the ring of the keyboard inside',
    '<p style="background:linear-gradient(#fff,#eee)"><input autofocus aria-label="Four" style="background:none;color:#111;outline-offset:-3px"></p>',
  ],
  [
    'a field with little in it, whose round edge the browser paints again a little differently',
    '<style>[data-a11y-bare] select { border-radius: 9px !important }</style><p style="background:linear-gradient(#fff,#eee)"><select aria-label="Four" style="appearance:none;width:90px;height:40px;border:1px solid #555;border-radius:8px;background:none;color:#111"><option>-</option></select></p>',
  ],
  [
    'a ring that a pseudo-element draws',
    '<style>.after { outline: none; position: relative } .after:focus-visible::after { content: ""; position: absolute; inset: -3px; border: 2px solid #00f }</style><button class="after">Four</button>',
  ],
  [
    'a hidden field that its label draws from somewhere else',
    '<style>#four:focus-visible ~ p b { outline: 2px solid #00f }</style><input type="checkbox" id="four" class="unseen"><p><label for="four"><b>Four</b></label></p>',
  ],
  [
    'a field whose ring is drawn by the box around it',
    '<style>.box { display: inline-block; padding: 12px } .box:focus-within { outline: 2px solid #00f } .box input { outline: none }</style><div class="box"><input aria-label="Four"></div>',
  ],
  [
    'a card that can be moved, with the same ring as the link it is made of',
    '<div tabindex="0" role="group" aria-label="Four"><a href="#four" style="display:block">Four</a></div>',
  ],
  [
    'a panel much taller than the window, come back to from its foot',
    '<section tabindex="0" aria-label="Four" style="height:9000px;display:flex;align-items:end"><button>Five</button></section>',
  ],
  [
    'a field under what the reader opened, which goes after it as the page moves',
    '<button aria-expanded="true" aria-controls="over">Four</button><div style="height:1500px"></div><p id="at"><input aria-label="Five" style="width:200px;border:2px solid #111;background:#eee"></p><div id="over" style="position:fixed;left:0;top:-99px;width:260px;height:60px;background:#eee"></div><script>document.addEventListener("scroll", () => { over.style.top = `${at.getBoundingClientRect().top - 9}px`; })</script>',
  ],
  [
    'a small control half under a bar',
    '<div style="height:900px"></div><button style="height:24px;margin-bottom:12px">Four</button><div style="position:sticky;bottom:0;height:24px;background:#fff">Bar</div>',
  ],
  [
    'a text over a gradient that can be read',
    '<p style="color:#fff;background:linear-gradient(#000,#333)">Easy to read</p>',
  ],
  [
    'a name in a drawing that can be read, though its page writes in a colour that could not',
    '<div style="color:#fff"><svg viewBox="0 0 100 40" width="300" role="img" aria-label="A plan"><rect width="100" height="40" fill="#fff"/><text x="5" y="20" font-size="6" fill="#111">Easy to read</text></svg></div>',
  ],
  [
    'a choice that its label draws, and a field in another one',
    '<style>label { position: relative; display: block; min-height: 24px } label:focus-within { outline: 2px solid #00f }</style><label>Four <input></label><label><input type="radio" class="unseen">Five</label>',
  ],
  [
    'a dialog whose only control keeps the keyboard',
    '<div role="dialog" aria-modal="true" aria-label="Four" style="position:fixed;inset:40px;background:#fff"><button autofocus onkeydown="event.key === \'Tab\' && event.preventDefault()">Close</button></div>',
  ],
  [
    'a name that ends in an ellipsis',
    '<p style="width:120px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A name longer than its place</p>',
  ],
  [
    'a text that is read once it is scrolled out from under a bar',
    '<div style="height:530px"></div><p style="background:linear-gradient(#fff,#eee)">Half covered here</p><div style="height:900px"></div><div style="position:fixed;inset:auto 0 0;height:200px;background:linear-gradient(transparent,#222)"></div>',
  ],
  [
    'a text under a bar that has a text of its own',
    '<div style="position:relative"><p style="background:linear-gradient(#fff,#eee)">Covered by it</p><p style="position:absolute;inset:0;margin:0;color:#fff;background:linear-gradient(#222,#333)">A bar</p></div>',
  ],
  [
    'a text that something covers, while the page goes from one theme into the other',
    '<style>::view-transition-group(root) { animation-duration: 2s }</style><script>matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => document.startViewTransition(() => {}))</script><div style="position:relative"><p style="background:linear-gradient(#fff,#eee)">Covered</p><div style="position:absolute;inset:0;background:#222"></div></div>',
  ],
  ['a text for a screen reader', '<span class="unseen">Said and not shown</span>'],
  [
    'a menu that is closed, kept past the edge',
    '<nav inert style="position:fixed;top:0;right:0;width:200px;transform:translateX(90%)"><a href="#four">Four</a></nav>',
  ],
  [
    'a row that a pointer can press anywhere, and its own control',
    '<div onclick="this.remove()">Four <button>Open four</button></div>',
  ],
  [
    'a control that takes the place of the one before it',
    '<div><i>One</i><button>Four</button><button onfocus="this.parentElement.querySelector(\'i\')?.remove()">Five</button></div>',
  ],
  [
    'a piece of a drawing whose name says every text in it, in an order of its own',
    '<svg viewBox="0 0 100 40" width="300" role="group" aria-label="A shelf"><g role="button" tabindex="0" aria-label="Shelf 2: box 1, garden tools"><rect x="10" y="8" width="80" height="24" fill="#fff"/><text x="12" y="18" font-size="6">1</text><text x="12" y="28" font-size="6">Garden t…</text><text x="60" y="28" font-size="6">Shelf 2</text></g></svg>',
  ],
  [
    'a name that ends in an ellipsis before what comes next',
    '<div style="display:flex;width:150px"><b style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Trade house</b><span style="white-space:nowrap">· Bank</span></div>',
  ],
  [
    'a card that a link without a text covers whole in a narrow window',
    '<style>#over { position:absolute; top:0; right:0; width:24px; height:24px } @media (width < 330px) { #over { inset:0; width:auto; height:auto } }</style><div style="position:relative"><p>A card</p><a id="over" href="#four" aria-label="Open it"></a></div>',
  ],
  [
    'the same controls under a bar, on a page that leaves it room',
    `<style>html { scroll-padding-top: 86px }</style>${linksUnderABar}`,
  ],
  [
    'a field that is drawn by the box around it',
    '<div style="display:inline-flex;border:1px solid #767676;border-radius:20px;padding:6px 12px">Find <input aria-label="Four" style="border:0;background:none"></div>',
  ],
  [
    'a field without an edge that says what it is',
    '<input aria-label="Title" placeholder="Title" style="border:0;background:none">',
  ],
  [
    'a field that is only a line under what is written',
    '<input aria-label="Four" style="border:0;border-bottom:1px solid #555;background:none">',
  ],
  [
    'a text that is written in the page itself',
    '<div contenteditable="true" role="textbox" aria-label="Four" style="min-height:24px">Five</div>',
  ],
  ['an open menu that is walked with the arrows', openMenu('')],
  ['an open menu that follows its button down the page', openMenuDownThePage],
  [
    'a text that an open menu covers in part, and its shadow with it',
    `<p style="position:fixed;top:180px;left:100px;margin:0;color:#737373;background:linear-gradient(#fff,#fff)">Words that go in under the menu</p>
    <style>[role=menu] { box-shadow: 0 0 16px 4px #0009 }</style>${openMenu('', { hides: false })}`,
  ],
  [
    'a text that the panel of a button covers in part, and its shadow with it',
    `<p style="position:fixed;top:180px;left:100px;margin:0;color:#737373;background:linear-gradient(#fff,#fff)">Words that go in under the panel</p>${openPanel('position:fixed;top:200px;left:20px;width:200px;height:80px')}`,
  ],
  [
    'an open menu that leaves the page in sight, over a part of a field',
    `<input aria-label="Seven" style="position:fixed;top:205px;left:20px;width:160px;height:30px;border:1px solid #555">${openMenu('', { hides: false })}`,
  ],
  [
    'a link that is only there with the keyboard on it, drawn over the control after it',
    '<style>#skip:not(:focus) { clip-path: inset(50%) }</style><div style="position:relative"><a id="skip" href="#four" style="position:absolute;top:8px;left:8px;background:#036;color:#fff;outline:none">Skip</a><button style="width:240px;height:60px;border:0;background:#fff">Home</button></div>',
  ],
  [
    'a link that reaches over its whole card, and wears its ring there',
    '<style>#over { outline: none; min-width: 0 } #over::after { content: ""; position: absolute; inset: 0 } #over:focus-visible::after { outline: 2px solid #00f; outline-offset: 2px }</style><div style="position:relative;max-width:240px;padding:40px 12px"><div><div><div><div><a id="over" href="#four" style="display:inline">Four</a></div></div></div></div></div>',
  ],
  [
    'a strip of tabs that hands the keyboard on to the one chosen, which no key had been on',
    '<div role="tablist" aria-label="Views" tabindex="0" onfocus="this.children[0].focus()" onkeydown="if (event.shiftKey) this.tabIndex = -1"><button role="tab" aria-selected="true" tabindex="-1">Four</button><button role="tab" aria-selected="false" tabindex="-1">Five</button></div>',
  ],
  [
    'a wide table',
    '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Figures"><table style="width:600px"><tr><td>One</td><td>Two</td></tr></table></div>',
  ],
];
