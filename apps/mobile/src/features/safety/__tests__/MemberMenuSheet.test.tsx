// The chat's ⋯ menu (05 M42 Actions: "header menu: Report member"; S0-127): a sheet over the chat with one row,
// "Report <full name>", and a visible Close (no drag-only way out, checklist G8). Pure, fed by props.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { MemberMenuSheet } from '../index';

const NAME = 'Karim Haddad';

describe('MemberMenuSheet', () => {
  it('offers "Report <full name>" and Close, each a button of at least 48 dp', async () => {
    await renderWithI18n(
      <MemberMenuSheet personName={NAME} onReport={jest.fn()} onClose={jest.fn()} />,
    );
    expectTouchTarget(screen.getByRole('button', { name: `Report ${NAME}` }));
    expectTouchTarget(screen.getByRole('button', { name: 'Close' }));
  });

  it('is headed by the member’s full name, the sheet’s title', async () => {
    await renderWithI18n(
      <MemberMenuSheet personName={NAME} onReport={jest.fn()} onClose={jest.fn()} />,
    );
    expect(screen.getByRole('header', { name: NAME })).toHaveProp('testID', 'sheet-title');
  });

  it('calls onReport and onClose from their buttons', async () => {
    const onReport = jest.fn();
    const onClose = jest.fn();
    await renderWithI18n(
      <MemberMenuSheet personName={NAME} onReport={onReport} onClose={onClose} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: `Report ${NAME}` }));
    expect(onReport).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
