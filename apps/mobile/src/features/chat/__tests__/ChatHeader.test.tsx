// M42's top bar (05 M42, S0-120; the M42 a11y annotations): Back, then the header, one button that opens the
// person card and is read "Karim Haddad, Verified, Today, to CST 07:30", with the trip (→ M26) as its
// accessibility action, then More (Report, Block). The check only when earned; the trip line by direction.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { ChatHeader, type ChatHeaderProps } from '../components/ChatHeader';

const NOW = new Date('2026-10-12T04:00:00Z'); // Mon 12 Oct, 07:00 in Beirut

function props(overrides: Partial<ChatHeaderProps> = {}): ChatHeaderProps {
  return {
    name: 'Karim Haddad',
    verified: true,
    trip: {
      direction: 'to_campus',
      campusCode: 'CST',
      departureAt: new Date('2026-10-12T04:30:00Z'),
    },
    now: NOW,
    onBack: jest.fn(),
    onOpenPerson: jest.fn(),
    onOpenTrip: jest.fn(),
    onMore: jest.fn(),
    ...overrides,
  };
}

describe('ChatHeader (05 M42)', () => {
  it('shows the full name and the trip line under it', async () => {
    await renderWithI18n(<ChatHeader {...props()} />);
    const texts = visibleTexts();
    expect(texts).toContain('Karim Haddad');
    expect(texts).toContain('Today · To CST 07:30');
    expect(texts.indexOf('Karim Haddad')).toBeLessThan(texts.indexOf('Today · To CST 07:30'));
  });

  // A member's full name shows in every ride context: it may take a second line, never lose its end at one.
  it('gives a long name a second line', async () => {
    await renderWithI18n(<ChatHeader {...props()} />);
    expect(screen.getByText('Karim Haddad')).toHaveProp('numberOfLines', 2);
  });

  it('is one button read with the name, the check and the spoken trip, which opens the person card', async () => {
    const onOpenPerson = jest.fn();
    await renderWithI18n(<ChatHeader {...props({ onOpenPerson })} />);
    const header = screen.getByRole('button', {
      name: 'Karim Haddad, Verified, Today, to CST 07:30',
    });
    await fireEvent.press(header);
    expect(onOpenPerson).toHaveBeenCalledTimes(1);
  });

  it('opens the trip (M26) through the header’s accessibility action', async () => {
    const onOpenTrip = jest.fn();
    const onOpenPerson = jest.fn();
    await renderWithI18n(<ChatHeader {...props({ onOpenTrip, onOpenPerson })} />);
    const header = screen.getByRole('button', { name: /^Karim Haddad/ });
    expect(header.props.accessibilityActions).toEqual(
      expect.arrayContaining([{ name: 'openTrip', label: 'Show the trip' }]),
    );
    await fireEvent(header, 'accessibilityAction', { nativeEvent: { actionName: 'openTrip' } });
    expect(onOpenTrip).toHaveBeenCalledTimes(1);
    expect(onOpenPerson).not.toHaveBeenCalled();
  });

  it('says nothing of Verified when the mark is not earned', async () => {
    await renderWithI18n(<ChatHeader {...props({ verified: false })} />);
    expect(screen.getByRole('button', { name: 'Karim Haddad, Today, to CST 07:30' })).toBeTruthy();
  });

  it('writes a from-campus trip as From, with the day', async () => {
    await renderWithI18n(
      <ChatHeader
        {...props({
          trip: {
            direction: 'from_campus',
            campusCode: 'CSM',
            departureAt: new Date('2026-10-14T14:00:00Z'), // Wed 14 Oct, 17:00
          },
        })}
      />,
    );
    expect(visibleTexts()).toContain('Wed 14 Oct · From CSM 17:00');
    expect(
      screen.getByRole('button', {
        name: 'Karim Haddad, Verified, Wednesday 14 October, from CSM 17:00',
      }),
    ).toBeTruthy();
  });

  it('has Back first and More last, each a named button', async () => {
    const onBack = jest.fn();
    const onMore = jest.fn();
    await renderWithI18n(<ChatHeader {...props({ onBack, onMore })} />);
    const names = screen
      .getAllByRole('button')
      .map((button) => button.props.accessibilityLabel as string);
    expect(names[0]).toBe('Back');
    expect(names[names.length - 1]).toBe('More');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await fireEvent.press(screen.getByRole('button', { name: 'More' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('keeps the header button at least 48 dp high', async () => {
    await renderWithI18n(<ChatHeader {...props()} />);
    expect(screen.getByRole('button', { name: /^Karim Haddad/ })).toHaveStyle({ minHeight: 48 });
  });
});
