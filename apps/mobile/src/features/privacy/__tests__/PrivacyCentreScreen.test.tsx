// M58, the Privacy centre (05 M58 as amended by S0-126; the S11-Privacy board, K2): rows only. "What CoUSJ
// keeps about you" first, with no supporting line; then, under "Your choices", Consents, Download my data, the
// Privacy notice and the data-protection contact; then Delete my account in red, apart, with no chevron's
// promise of a page of settings. The contact row shows only when the config holds an address. Each row is one
// button named by its text; the bar holds Back. What a row opens is the caller's.
import { fireEvent, screen, within } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n } from '../../../test/render';
import { PrivacyCentreScreen, type PrivacyDestination } from '../screens/PrivacyCentreScreen';

const ROWS: [string, PrivacyDestination][] = [
  ['What CoUSJ keeps about you', 'whatWeKeep'],
  ['Consents', 'consents'],
  ['Download my data', 'export'],
  ['Privacy notice', 'notice'],
  ['Contact the data-protection contact', 'contact'],
  ['Delete my account', 'delete'],
];

describe('PrivacyCentreScreen (M58)', () => {
  it('shows the title, the rows in order, and "Your choices" over the choices', async () => {
    await renderWithI18n(<PrivacyCentreScreen contact onOpen={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByRole('header', { name: 'Privacy centre' })).toBeOnTheScreen();
    expect(screen.getByText('Your choices')).toBeOnTheScreen();
    const names = screen
      .getAllByRole('button')
      .map((button) => button.props.accessibilityLabel as string)
      .filter((name) => name !== 'Back');
    expect(names).toEqual(ROWS.map(([name]) => name));
  });

  it.each(ROWS)('the row "%s" opens %s', async (name, destination) => {
    const onOpen = jest.fn();
    await renderWithI18n(<PrivacyCentreScreen contact onOpen={onOpen} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(onOpen).toHaveBeenCalledWith(destination);
  });

  it('has no contact row while the config holds no address', async () => {
    await renderWithI18n(
      <PrivacyCentreScreen contact={false} onOpen={jest.fn()} onBack={jest.fn()} />,
    );
    expect(
      screen.queryByRole('button', { name: 'Contact the data-protection contact' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeOnTheScreen();
  });

  it('draws a line under each row, as the board does (issue 1418, day-safety-22)', async () => {
    await renderWithI18n(<PrivacyCentreScreen contact onOpen={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByTestId('privacy-row-delete')).toHaveStyle({ borderBottomWidth: 1 });
  });

  it.each([
    ['whatWeKeep', 'privacy.kept'],
    ['consents', 'consent.list'],
    ['export', 'export'],
    ['notice', 'document'],
    ['contact', 'contact.email'],
    ['delete', 'delete'],
  ] as const)('the %s row leads with the board’s icon (M58 board)', async (row, icon) => {
    const glyph = await glyphOf(icon);
    await renderWithI18n(<PrivacyCentreScreen contact onOpen={jest.fn()} onBack={jest.fn()} />);
    const drawn = within(screen.getByTestId(`privacy-row-${row}`));
    expect(drawn.getByText(glyph, { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('Back goes back', async () => {
    const onBack = jest.fn();
    await renderWithI18n(<PrivacyCentreScreen contact onOpen={jest.fn()} onBack={onBack} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
