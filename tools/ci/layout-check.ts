// Reads a `uiautomator dump` of one screen and reports layout faults (the Android tour, android-tour.ts):
// two controls or texts covering each other, one under the status or navigation bar, one partly under a sheet,
// one cut at the side of the screen, and a touch target under 48 dp. It judges drawn bounds only: a hitSlop is
// not in the dump, so such a target is accepted in e2e/layout-accepted.yaml with that reason. The map is not
// looked into (its markers are no views; tools/map-check has them).
import { parse } from 'yaml';

export interface Display {
  width: number;
  height: number;
  /** `wm density`, in dpi. */
  density: number;
  /** The status bar's and the navigation bar's heights, in pixels. */
  top: number;
  bottom: number;
}

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface UiNode {
  id: string;
  text: string;
  desc: string;
  cls: string;
  pkg: string;
  clickable: boolean;
  scrollable: boolean;
  box: Box;
  children: UiNode[];
}

export const KINDS = ['overlap', 'under-bar', 'under-sheet', 'cut', 'small-target'] as const;
export type Kind = (typeof KINDS)[number];

export interface Finding {
  kind: Kind;
  /** The node: its resource-id, else what it says. */
  node: string;
  other?: string;
  detail?: string;
  box: Box;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (value: string): string =>
  value.replaceAll(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (all, name: string) => {
    if (!name.startsWith('#')) return ENTITIES[name] ?? all;
    const hex = name[1] === 'x';
    return String.fromCodePoint(Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10));
  });

/** The tree of a dump; the returned roots are the `<hierarchy>`'s children. */
export function parseDump(xml: string): UiNode[] {
  const roots: UiNode[] = [];
  const open: UiNode[] = [];
  for (const tag of xml.matchAll(/<node((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|<\/node>/g)) {
    if (tag[0] === '</node>') {
      open.pop();
      continue;
    }
    const attributes = new Map(
      [...(tag[1] ?? '').matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], decode(a[2] ?? '')]),
    );
    const bounds = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(attributes.get('bounds') ?? '');
    const node: UiNode = {
      id: attributes.get('resource-id') ?? '',
      text: attributes.get('text') ?? '',
      desc: attributes.get('content-desc') ?? '',
      cls: attributes.get('class') ?? '',
      pkg: attributes.get('package') ?? '',
      clickable:
        attributes.get('clickable') === 'true' || attributes.get('long-clickable') === 'true',
      scrollable: attributes.get('scrollable') === 'true',
      box: {
        x1: Number(bounds?.[1] ?? 0),
        y1: Number(bounds?.[2] ?? 0),
        x2: Number(bounds?.[3] ?? 0),
        y2: Number(bounds?.[4] ?? 0),
      },
      children: [],
    };
    (open.at(-1)?.children ?? roots).push(node);
    if (tag[2] !== '/') open.push(node);
  }
  return roots;
}

export function nameOf(node: UiNode): string {
  if (node.id !== '') return node.id;
  const said = node.text || node.desc;
  return said === '' ? node.cls : `text "${said.replaceAll('\n', ' ').slice(0, 60)}"`;
}

interface Item {
  node: UiNode;
  /** The nodes above it. */
  above: UiNode[];
}

/** Controls and texts: what a person reads or touches. */
function itemsOf(roots: readonly UiNode[]): Item[] {
  const items: Item[] = [];
  const walk = (node: UiNode, above: UiNode[]): void => {
    if (node.id === 'maplibre-map') return;
    const says = node.text !== '' || node.desc !== '';
    const { x1, x2, y1, y2 } = node.box;
    if ((node.clickable || says) && x2 > x1 && y2 > y1) items.push({ node, above });
    for (const child of node.children) walk(child, [...above, node]);
  };
  for (const root of roots) walk(root, []);
  return items;
}

const holds = (outer: Item, inner: Item): boolean => inner.above.includes(outer.node);

/** An icon of the icon font: private-use characters only. */
const isIcon = (node: UiNode): boolean => /^[\p{Co}]+$/u.test(node.text);

/** A tab's label is laid out as wide as its tab, so at the first and last tab it ends on the screen's edge. */
function fillsTab(item: Item): boolean {
  const tab = item.above.findLast((n) => n.id.startsWith('tabs.'));
  return tab !== undefined && tab.box.x1 === item.node.box.x1 && tab.box.x2 === item.node.box.x2;
}

/** True when `a` is drawn over `b` by design: a count badge, or a text field's own label. */
function onPurpose(a: UiNode, b: UiNode): boolean {
  if (a.id.endsWith('.badge')) return a.id === `${b.id}.badge` || isIcon(b);
  const field = /^(.+?)-(?:label-(?:in)?active|placeholder)$/.exec(a.id)?.[1];
  return field !== undefined && field === b.id;
}

/** The nearest list above the node, if it has one. */
const listOf = (item: Item): UiNode | undefined => item.above.findLast((n) => n.scrollable);

const sideways = (item: Item): boolean =>
  item.above.some((n) => n.cls.endsWith('HorizontalScrollView'));

/** True when the item touches its list's top or bottom edge: it is scrolled partly out. */
function clippedByList(item: Item): boolean {
  const list = listOf(item);
  return list !== undefined && (item.node.box.y1 <= list.box.y1 || item.node.box.y2 >= list.box.y2);
}

export function checkLayout(xml: string, display: Display): Finding[] {
  const roots = parseDump(xml);
  if (roots.length === 0) throw new Error('layout-check: the dump has no nodes');
  const items = itemsOf(roots);
  const px = display.density / 160;
  // Two dp of tolerance for rounding.
  const slack = 2 * px;
  const found: Finding[] = [];
  const add = (kind: Kind, item: Item, more: Partial<Finding> = {}): void => {
    found.push({ kind, node: nameOf(item.node), box: item.node.box, ...more });
  };

  // A sheet is found by its handle (ui/AppBottomSheet.tsx `<testID>-handle`).
  const handles = items.filter((i) => i.node.id.endsWith('sheet-handle'));

  for (const item of items) {
    const { x1, y1, x2, y2 } = item.node.box;
    // A list runs behind the navigation bar on purpose: what is there now scrolls clear. Whether its last row
    // can is not to be seen in one still screen.
    const low = y2 > display.height - display.bottom + slack && listOf(item) === undefined;
    if (y1 < display.top - slack || low) add('under-bar', item);
    for (const handle of handles) {
      const edge = handle.node.box.y1;
      if (item === handle || holds(item, handle) || holds(handle, item)) continue;
      if (y1 < edge - slack && y2 > edge + slack)
        add('under-sheet', item, { other: nameOf(handle.node) });
    }
    // Full width is a row; one side only is something that runs off.
    if (!sideways(item) && !fillsTab(item) && x1 <= 0 !== x2 >= display.width) {
      if (item.node.text !== '') add('cut', item);
    }
    if (item.node.clickable && !clippedByList(item)) {
      const width = (x2 - x1) / px;
      const height = (y2 - y1) / px;
      if (width < 47.5 || height < 47.5)
        add('small-target', item, {
          detail: `${String(Math.round(width))} x ${String(Math.round(height))} dp`,
        });
    }
  }

  const sheetEdges = handles.map((h) => h.node.box.y1);
  for (const [at, a] of items.entries()) {
    for (const b of items.slice(at + 1)) {
      if (holds(a, b) || holds(b, a)) continue;
      if (onPurpose(a.node, b.node) || onPurpose(b.node, a.node)) continue;
      const wide = Math.min(a.node.box.x2, b.node.box.x2) - Math.max(a.node.box.x1, b.node.box.x1);
      const tall = Math.min(a.node.box.y2, b.node.box.y2) - Math.max(a.node.box.y1, b.node.box.y1);
      if (wide <= slack || tall <= slack) continue;
      // Across a sheet's edge it is `under-sheet`, said once above.
      if (sheetEdges.some((edge) => a.node.box.y1 < edge !== b.node.box.y1 < edge)) continue;
      add('overlap', a, { other: nameOf(b.node) });
    }
  }
  return found;
}

export interface Accepted {
  /** The screen's name in the tour, or `*` for every screen. */
  screen: string;
  kind: Kind;
  node: string;
  /** Only the finding with this second node; without it, every one of the kind on the node. */
  other?: string;
  reason: string;
}

/** e2e/layout-accepted.yaml: a list; every entry says why. */
export function parseAccepted(text: string): Accepted[] {
  const list: unknown = parse(text) ?? [];
  if (!Array.isArray(list)) throw new Error('layout-accepted: not a list');
  return list.map((entry: unknown, at) => {
    const bad = (what: string): Error =>
      new Error(`layout-accepted entry ${String(at + 1)}: ${what}`);
    if (typeof entry !== 'object' || entry === null) throw bad('not a mapping');
    const fields = entry as Record<string, unknown>;
    const extra = Object.keys(fields).find(
      (key) => !['screen', 'kind', 'node', 'other', 'reason'].includes(key),
    );
    if (extra !== undefined) throw bad(`unknown key ${extra}`);
    for (const key of ['screen', 'kind', 'node', 'reason']) {
      const value = fields[key];
      if (typeof value !== 'string' || value.trim() === '') throw bad(`${key} is missing`);
    }
    if (!KINDS.includes(fields['kind'] as Kind)) throw bad('unknown kind');
    return fields as unknown as Accepted;
  });
}

export function applyAccepted(
  findings: readonly Finding[],
  screen: string,
  accepted: readonly Accepted[],
): { open: Finding[]; accepted: { finding: Finding; reason: string }[] } {
  const open: Finding[] = [];
  const dropped: { finding: Finding; reason: string }[] = [];
  for (const finding of findings) {
    const entry = accepted.find(
      (a) =>
        (a.screen === '*' || a.screen === screen) &&
        a.kind === finding.kind &&
        a.node === finding.node &&
        (a.other === undefined || a.other === finding.other),
    );
    if (entry === undefined) open.push(finding);
    else dropped.push({ finding, reason: entry.reason });
  }
  return { open, accepted: dropped };
}
