// The layout checker on planted bad screens: each fault it claims to catch is drawn here in the shape
// `uiautomator dump` writes, and a clean screen must stay clean.
import { describe, expect, it } from 'vitest';
import {
  applyAccepted,
  checkLayout,
  parseAccepted,
  parseDump,
  type Display,
} from './layout-check.ts';

// 1080 x 2400 at 420 dpi: 48 dp = 126 px. A 128 px status bar and a 126 px navigation bar.
const DISPLAY: Display = { width: 1080, height: 2400, density: 420, top: 128, bottom: 126 };

interface N {
  id?: string;
  text?: string;
  desc?: string;
  cls?: string;
  click?: boolean;
  scroll?: boolean;
  box: [number, number, number, number];
  kids?: N[];
}

function xml(n: N): string {
  const [a, b, c, d] = n.box;
  return (
    `<node index="0" text="${n.text ?? ''}" resource-id="${n.id ?? ''}" ` +
    `class="${n.cls ?? 'android.view.ViewGroup'}" package="app.cousj.dev" content-desc="${n.desc ?? ''}" ` +
    `checkable="false" clickable="${String(n.click ?? false)}" long-clickable="false" ` +
    `scrollable="${String(n.scroll ?? false)}" bounds="[${String(a)},${String(b)}][${String(c)},${String(d)}]">` +
    `${(n.kids ?? []).map(xml).join('')}</node>`
  );
}

const screen = (...kids: N[]): string =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">` +
  `${xml({ box: [0, 0, 1080, 2400], kids })}</hierarchy>`;

const button = (id: string, box: N['box']): N => ({ id, desc: id, click: true, box });
const words = (text: string, box: N['box']): N => ({
  text,
  cls: 'android.widget.TextView',
  box,
});

const kinds = (dump: string): string[] => checkLayout(dump, DISPLAY).map((f) => f.kind);

describe('checkLayout', () => {
  it('finds nothing on a clean screen, a button around its own label included', () => {
    const dump = screen(
      { ...button('save', [63, 2000, 1017, 2126]), kids: [words('Save', [480, 2030, 600, 2096])] },
      words('Your trip', [63, 200, 500, 270]),
    );
    expect(checkLayout(dump, DISPLAY)).toEqual([]);
  });

  it('finds two texts that cover each other', () => {
    const dump = screen(words('Pickup', [63, 200, 400, 270]), words('07:39', [300, 220, 600, 290]));
    const found = checkLayout(dump, DISPLAY);
    expect(found.map((f) => f.kind)).toEqual(['overlap']);
    expect(found[0]).toMatchObject({ node: 'text "Pickup"', other: 'text "07:39"' });
  });

  it('finds two controls that cover each other', () => {
    expect(
      kinds(screen(button('a', [100, 300, 300, 500]), button('b', [250, 300, 450, 500]))),
    ).toEqual(['overlap']);
  });

  it('allows neighbours that only touch', () => {
    expect(
      kinds(screen(button('a', [100, 300, 300, 500]), button('b', [300, 300, 500, 500]))),
    ).toEqual([]);
  });

  it('finds a control under the status bar and a text under the navigation bar', () => {
    expect(kinds(screen(button('back', [20, 60, 180, 200])))).toEqual(['under-bar']);
    expect(kinds(screen(words('Cancel', [400, 2300, 600, 2360])))).toEqual(['under-bar']);
  });

  it('finds a control partly under a sheet, and leaves the sheet’s own controls alone', () => {
    const handle = button('trip.sheet-handle', [0, 1400, 1080, 1526]);
    const dump = screen(button('zoom', [900, 1330, 1040, 1470]), handle, {
      id: 'trip.sheet-content',
      box: [0, 1526, 1080, 2274],
      kids: [words('Karim Haddad', [63, 1600, 500, 1670])],
    });
    const found = checkLayout(dump, DISPLAY);
    expect(found.map((f) => [f.kind, f.node])).toEqual([['under-sheet', 'zoom']]);
  });

  it('finds a text cut at the side of the screen', () => {
    expect(kinds(screen(words('Science and Technol', [600, 400, 1080, 470])))).toEqual(['cut']);
  });

  it('allows a full-width row and a chip cut by a sideways list', () => {
    const dump = screen(button('row', [0, 400, 1080, 600]), {
      cls: 'android.widget.HorizontalScrollView',
      scroll: true,
      box: [0, 700, 1080, 850],
      kids: [words('Thu, 7 Jan', [950, 720, 1080, 830])],
    });
    expect(kinds(dump)).toEqual([]);
  });

  it('finds a target under 48 dp', () => {
    const found = checkLayout(screen(button('close', [100, 300, 180, 380])), DISPLAY);
    expect(found.map((f) => f.kind)).toEqual(['small-target']);
    expect(found[0]?.detail).toBe('30 x 30 dp');
  });

  it('does not call a row scrolled half out of its list too small', () => {
    const dump = screen({
      cls: 'android.widget.ScrollView',
      scroll: true,
      box: [0, 300, 1080, 2000],
      kids: [button('row', [0, 1960, 1080, 2000])],
    });
    expect(kinds(dump)).toEqual([]);
  });

  it('does not look inside the map', () => {
    const dump = screen({
      id: 'maplibre-map',
      box: [0, 0, 1080, 2400],
      kids: [button('marker', [10, 10, 20, 20])],
    });
    expect(kinds(dump)).toEqual([]);
  });

  it('refuses a dump with no nodes, so an empty dump never passes as clean', () => {
    expect(() => checkLayout('', DISPLAY)).toThrow('no nodes');
  });

  it('reads escaped text', () => {
    const [root] = parseDump(screen(words('Maya &amp; &quot;K&quot;&#10;2', [1, 2, 3, 4])));
    expect(root?.children[0]?.text).toBe('Maya & "K"\n2');
  });
});

describe('what is drawn over on purpose', () => {
  const icon = '\u{F009C}';

  it('allows a badge on its button or on an icon, and still finds one on a text', () => {
    const bell = button('home.bell', [900, 200, 1040, 340]);
    const badge = words('2', [980, 200, 1040, 260]);
    expect(kinds(screen(bell, { ...badge, id: 'home.bell.badge' }))).toEqual([]);
    const glyph = words(icon, [400, 2000, 480, 2080]);
    const count = { ...words('3', [450, 1990, 500, 2040]), id: 'tabs.requests.badge' };
    expect(kinds(screen(glyph, count))).toEqual([]);
    expect(kinds(screen(words('Requests', [400, 2000, 600, 2080]), count))).toEqual(['overlap']);
  });

  it('allows a field\u2019s floating label and placeholder, and no other text on the field', () => {
    const field = button('find.time-face-input', [63, 600, 1017, 760]);
    const over = (id: string): string =>
      screen(field, { ...words('Arrive by', [100, 620, 400, 680]), id });
    expect(kinds(over('find.time-face-input-label-inactive'))).toEqual([]);
    expect(kinds(over('find.time-face-input-placeholder'))).toEqual([]);
    expect(kinds(over('find.other-label-inactive'))).toEqual(['overlap']);
  });

  it('leaves a list\u2019s rows that run behind the navigation bar, not the status bar or a fixed button', () => {
    const list = (box: N['box'], kid: N): N => ({
      cls: 'android.widget.ScrollView',
      scroll: true,
      box,
      kids: [kid],
    });
    const row = words('Maya', [63, 2250, 500, 2330]);
    expect(kinds(screen(list([0, 300, 1080, 2400], row)))).toEqual([]);
    expect(kinds(screen(row))).toEqual(['under-bar']);
    const top = words('Maya', [63, 60, 500, 140]);
    expect(kinds(screen(list([0, 0, 1080, 2000], top)))).toEqual(['under-bar']);
  });
});

describe('a tab bar\u2019s labels', () => {
  const label = (box: N['box']): N => words('Profile', box);
  const item = (kid: N): N => ({
    id: 'tabs.profile',
    click: true,
    box: [864, 2100, 1080, 2274],
    kids: [kid],
  });

  it('are laid out as wide as their tab, which is no cut at the screen\u2019s edge', () => {
    expect(kinds(screen(item(label([864, 2200, 1080, 2260]))))).toEqual([]);
  });

  it('are still cut when narrower than the tab, or when the same box is not in a tab', () => {
    expect(kinds(screen(item(label([950, 2200, 1080, 2260]))))).toEqual(['cut']);
    const row: N = { ...item(label([864, 2200, 1080, 2260])), id: 'trips.row.1' };
    expect(kinds(screen(row))).toEqual(['cut']);
  });
});

describe('accepted findings', () => {
  const found = checkLayout(screen(button('close', [100, 300, 180, 380])), DISPLAY);

  it('drops a finding that has a written reason, for its screen only', () => {
    const accepted = parseAccepted(
      '- screen: M11\n  kind: small-target\n  node: close\n  reason: hitSlop makes it 48 dp\n',
    );
    expect(applyAccepted(found, 'M11', accepted).open).toEqual([]);
    expect(applyAccepted(found, 'M11', accepted).accepted).toHaveLength(1);
    expect(applyAccepted(found, 'M12', accepted).open).toHaveLength(1);
  });

  it('refuses an entry with no reason, an unknown kind or an unknown key', () => {
    expect(() => parseAccepted('- screen: M11\n  kind: small-target\n  node: a\n')).toThrow(
      'reason',
    );
    expect(() => parseAccepted("- {screen: a, kind: ugly, node: a, reason: 'x'}\n")).toThrow(
      'kind',
    );
    expect(() => parseAccepted('- {screen: a, kind: cut, node: a, reason: x, why: y}\n')).toThrow(
      'why',
    );
  });

  it('can name the other node too, so that only that pair is accepted', () => {
    const pair = checkLayout(
      screen(button('trip.day', [0, 300, 600, 500]), button('send', [300, 300, 900, 500])),
      DISPLAY,
    );
    const entry = (other: string) =>
      parseAccepted(`- {screen: a, kind: overlap, node: trip.day, other: ${other}, reason: x}\n`);
    expect(applyAccepted(pair, 'a', entry('send')).open).toEqual([]);
    expect(applyAccepted(pair, 'a', entry('else')).open).toHaveLength(1);
  });

  it('reads an empty list', () => {
    expect(parseAccepted('# nothing yet\n[]\n')).toEqual([]);
  });
});
