// M66's renderer (05 §5 M66, §2's note as built): a legal text's bodyMd, parsed by lib/markdown-lite, drawn
// as plain React Native text with no WebView. Headings are headers, bullets are readable items, bold is
// the emphasized weight, and a link is a link that asks first, naming its host, and opens the system
// browser only on "Open" (08 BR-10.2: "links shown as text and opened only after confirmation, https:
// only"). The text here is a fixture, no real wording.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { Alert, Linking, Platform, type AlertButton } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { LegalMarkdown } from '../components/LegalMarkdown';

const BODY = [
  '# Fixture heading one',
  '## Fixture heading two',
  '### Fixture heading three',
  '',
  'A first fixture paragraph with **bold words** and a [fixture link](https://docs.example.test/page).',
  '',
  '- First fixture item',
  '- Second fixture item',
  '',
  'A plain [http link](http://docs.example.test/x) stays text.',
].join('\n');

const OS = Platform.OS === 'ios' ? 'ios' : 'android';

interface Node {
  type: string;
  children: (Node | string)[] | null;
}

/** Every element type in the rendered tree. */
function types(): string[] {
  const seen: string[] = [];
  const visit = (node: Node | Node[] | string | null): void => {
    if (node === null || typeof node === 'string') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    seen.push(node.type);
    (node.children ?? []).forEach(visit);
  };
  visit(screen.toJSON());
  return seen;
}

let alert: jest.SpyInstance;
let openURL: jest.SpyInstance;

beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  // jest-expo's Linking.openURL is already a mock, which spyOn returns as it is: its calls start at none.
  openURL.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** The buttons of the one confirmation asked. */
function confirmation(): { title: string; message: string; buttons: AlertButton[] } {
  expect(alert).toHaveBeenCalledTimes(1);
  const [title, message, buttons] = alert.mock.calls[0] as [string, string, AlertButton[]];
  return { title, message, buttons };
}

describe('LegalMarkdown: M66 renderer', () => {
  it('draws the three heading levels as headers, in order, at the token roles', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    const headers = screen.getAllByRole('header');
    expect(headers.map((node) => [node.props.children].flat().join(''))).toEqual([
      'Fixture heading one',
      'Fixture heading two',
      'Fixture heading three',
    ]);
    const size = (role: keyof typeof tokens.font.role) =>
      (tokens.font.role[role] as Record<string, { fontSize: number }>)[OS]?.fontSize;
    expect(headers[0]).toHaveStyle({ fontSize: size('screenTitle') });
    expect(headers[1]).toHaveStyle({ fontSize: size('cardTitle') });
    expect(headers[2]).toHaveStyle({ fontSize: size('sectionTitle') });
  });

  it('draws a paragraph as body text, with its bold span at the emphasized weight', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    expect(screen.getByText(/^A first fixture paragraph with/)).toHaveStyle({
      fontSize: (tokens.font.role.body as Record<string, { fontSize: number }>)[OS]?.fontSize,
    });
    expect(screen.getByText('bold words')).toHaveStyle({
      fontWeight: tokens.font.role.cardTitle[OS].fontWeight,
    });
  });

  it('draws its bold span in the medium family on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    expect(screen.getByText('bold words')).toHaveStyle({
      fontFamily: 'sans-serif-medium',
      fontWeight: 'normal',
    });
    jest.restoreAllMocks();
  });

  it('draws each bullet as a readable item behind a decorative dot', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    for (const item of ['First fixture item', 'Second fixture item']) {
      expect(isHiddenFromAccessibility(screen.getByText(item))).toBe(false);
    }
    const dots = screen.getAllByTestId('legal-markdown-bullet-dot', {
      includeHiddenElements: true,
    });
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(isHiddenFromAccessibility(dot)).toBe(true);
  });

  it('a link asks first, naming its host, and opens the system browser only on Open', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    await fireEvent.press(screen.getByRole('link', { name: 'fixture link' }));
    const { title, message, buttons } = confirmation();
    expect(title).toBe('Open this link?');
    expect(message).toBe('This opens docs.example.test in your browser.');
    expect(buttons.map((button) => button.text)).toEqual(['Cancel', 'Open']);
    expect(buttons[0]?.style).toBe('cancel');
    expect(openURL).not.toHaveBeenCalled();
    buttons[1]?.onPress?.();
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://docs.example.test/page');
  });

  it('a cancelled confirmation opens nothing', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    await fireEvent.press(screen.getByRole('link', { name: 'fixture link' }));
    confirmation().buttons[0]?.onPress?.();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('a link that is not https stays plain text, with no link role', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    expect(screen.queryByRole('link', { name: /http link/ })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(
      screen.getByText('A plain [http link](http://docs.example.test/x) stays text.'),
    ).toBeOnTheScreen();
  });

  it('draws plain text only: no WebView anywhere in the tree', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />);
    const seen = types();
    expect(seen).toContain('Text');
    expect(seen.filter((type) => /web/i.test(type))).toEqual([]);
  });

  it('asks in the i18n catalogue, with no hard-coded text (05 §13.2)', async () => {
    await renderWithI18n(<LegalMarkdown bodyMd={BODY} />, { pseudo: true });
    await fireEvent.press(screen.getByRole('link', { name: 'fixture link' }));
    const { title, message, buttons } = confirmation();
    for (const text of [title, message, ...buttons.map((button) => button.text ?? '')]) {
      expect(text).toMatch(/^\[.*\]$/u);
    }
    expect(message).toContain('docs.example.test');
  });
});
