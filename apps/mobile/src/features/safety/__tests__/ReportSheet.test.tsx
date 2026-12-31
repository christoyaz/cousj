// M62, Report (05 M62 as amended by S0-127; a11y-annotations M62, P9; copy-notes §M62): two steps in one
// component. Step 1 "Report <full name>" / "What happened?" lists the categories as rows; step 2 has the
// chosen category as its title, the optional note (at most 1,000 characters), "Also block <full name>", the
// moderator line and Send report. A pure component fed by props (the RPC comes with the database part).
// Fictitious personas only (02 §12.1).
import { tokens } from '@cousj/design-tokens';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget, touchTarget } from '../../../test/touch-target';
import { ReportSheet, type ReportCategory, type ReportSheetProps } from '../index';

const NAME = 'Karim Haddad';
const CATEGORIES = [
  ['Unsafe driving', 'unsafe_driving'],
  ['Harassment or threats', 'harassment'],
  ['Inappropriate messages', 'inappropriate_message'],
  ['Asked for cash or more money', 'asked_for_cash_or_fare'],
  // 02 §4 gives the charter row its own value (#358), so a moderator reads what the member picked.
  ["Didn't respect the charter", 'charter'],
  ['Fake or impersonated profile', 'fake_identity'],
  ['Other', 'other'],
] as const satisfies readonly (readonly [string, ReportCategory])[];
const NOTE_MAX = 1000;

function props(rest: Partial<ReportSheetProps> = {}): ReportSheetProps {
  return { subjectName: NAME, onSubmit: jest.fn(), onClose: jest.fn(), status: 'idle', ...rest };
}
const noteField = () => screen.getByLabelText('Add details (optional)');
const alsoBlock = () => screen.getByRole('checkbox', { name: `Also block ${NAME}` });
const send = () => screen.getByRole('button', { name: 'Send report' });
async function openStep2(label: string) {
  await fireEvent.press(screen.getByRole('button', { name: label }));
}

describe('ReportSheet, as the board draws step 2 (issue 1418, day-safety-26 and 27)', () => {
  it('has full-width checkbox rows, a details box of at least 88 dp and a 16 sp category title', async () => {
    await renderWithI18n(<ReportSheet {...props({ canAttachConversation: true })} />);
    await openStep2('Other');
    for (const box of screen.getAllByRole('checkbox')) {
      expect(touchTarget(box).height).toBeGreaterThanOrEqual(tokens.layout.listRowOneLine);
    }
    expect(StyleSheet.flatten(noteField().props.style as object)).toMatchObject({ minHeight: 88 });
    expect(
      StyleSheet.flatten(
        within(screen.getByRole('header', { name: 'Other' })).getByText('Other').props
          .style as object,
      ),
    ).toMatchObject({
      fontSize: tokens.font.role.cardTitle[Platform.OS === 'ios' ? 'ios' : 'android'].fontSize,
    });
  });
});

describe('ReportSheet, step 1 (S11-Safety F1)', () => {
  it('names the member in full as the header and asks "What happened?"', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    expect(screen.getByRole('header', { name: `Report ${NAME}` })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: `Report ${NAME}` })).toHaveProp(
      'testID',
      'sheet-title',
    );
    expect(screen.getByText('What happened?')).toBeOnTheScreen();
  });

  it('lists the seven categories as buttons, in the design order, and no Payment problem', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    const names = CATEGORIES.map(([label]) => label);
    for (const name of names) {
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    }
    // Close is the only other button (a11y-annotations P9, checklist G8).
    expect(screen.getAllByRole('button')).toHaveLength(names.length + 1);
    expect(screen.queryByRole('button', { name: 'Payment problem' })).toBeNull();
  });

  it('shows Payment problem, before Other, only when X6 is on', async () => {
    await renderWithI18n(<ReportSheet {...props({ showPaymentCategory: true })} />);
    const names = screen
      .getAllByRole('button')
      .map((button) => button.props.accessibilityLabel as string);
    expect(names.indexOf('Payment problem')).toBe(names.indexOf('Other') - 1);
    expect(names).toHaveLength(CATEGORIES.length + 2);
  });

  it('has a visible Close that closes, and no form yet', async () => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Send report' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByLabelText('Add details (optional)')).toBeNull();
  });

  it('every row and Close are at least 48 dp', async () => {
    await renderWithI18n(<ReportSheet {...props({ showPaymentCategory: true })} />);
    for (const button of screen.getAllByRole('button')) expectTouchTarget(button);
  });
});

describe('ReportSheet, step 2 (S11-Safety F3)', () => {
  it('takes the chosen category as its title and shows the form', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Inappropriate messages');
    expect(screen.getByRole('header', { name: 'Inappropriate messages' })).toBeOnTheScreen();
    expect(screen.queryByText('What happened?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unsafe driving' })).toBeNull();
    expect(noteField()).toBeOnTheScreen();
    expect(alsoBlock()).not.toBeChecked();
    expect(
      screen.getByText(`A moderator reviews every report. ${NAME} isn't told who reported.`),
    ).toBeOnTheScreen();
    expect(send()).toBeEnabled();
  });

  it('Back returns to the list, and a new choice starts clean', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    await fireEvent.changeText(noteField(), 'Something');
    await fireEvent.press(alsoBlock());
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('header', { name: `Report ${NAME}` })).toBeOnTheScreen();
    await openStep2('Harassment or threats');
    expect(noteField().props.value).toBe('');
    expect(alsoBlock()).not.toBeChecked();
  });

  it('Close on step 2 closes too', async () => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Other');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it.each(CATEGORIES)('"%s" sends the category %s', async (label, category) => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2(label);
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
    expect(p.onSubmit).toHaveBeenCalledWith({
      category,
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('"Didn\'t respect the charter" keeps its own title on step 2 and is filed as charter', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2("Didn't respect the charter");
    expect(screen.getByRole('header', { name: "Didn't respect the charter" })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Other' })).toBeNull();
  });

  it('Payment problem sends the category payment', async () => {
    const p = props({ showPaymentCategory: true });
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Payment problem');
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledWith({
      category: 'payment',
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('sends the trimmed note, and null for a note of white space', async () => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Unsafe driving');
    await fireEvent.changeText(noteField(), '  He ran a red light.  ');
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenLastCalledWith({
      category: 'unsafe_driving',
      note: 'He ran a red light.',
      alsoBlock: false,
      includeConversation: false,
    });
    await fireEvent.changeText(noteField(), '   ');
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenLastCalledWith({
      category: 'unsafe_driving',
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('"Also block" is a checkbox that reports checked and is sent', async () => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Harassment or threats');
    expect(alsoBlock()).not.toBeChecked();
    await fireEvent.press(alsoBlock());
    expect(alsoBlock()).toBeChecked();
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledWith({
      category: 'harassment',
      note: null,
      alsoBlock: true,
      includeConversation: false,
    });
    await fireEvent.press(alsoBlock());
    expect(alsoBlock()).not.toBeChecked();
  });

  it('canBlock false: no checkbox, nothing to block, the moderator line stays', async () => {
    const p = props({ canBlock: false });
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Fake or impersonated profile');
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/A moderator reviews every report\./u)).toBeOnTheScreen();
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledWith({
      category: 'fake_identity',
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('the controls are at least 48 dp', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    expectTouchTarget(send());
    expectTouchTarget(alsoBlock());
    expectTouchTarget(screen.getByRole('button', { name: 'Back' }));
    expectTouchTarget(screen.getByRole('button', { name: 'Close' }));
  });
});

describe('ReportSheet, the note (at most 1,000 characters)', () => {
  it('cuts the note at 1,000 characters', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    await fireEvent.changeText(noteField(), 'a'.repeat(NOTE_MAX + 25));
    expect((noteField().props.value as string).length).toBe(NOTE_MAX);
  });

  it('shows no counter until the note is near the limit, then "950 / 1000"', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    expect(screen.queryByText(/\/ 1000/u)).toBeNull();
    await fireEvent.changeText(noteField(), 'a'.repeat(500));
    expect(screen.queryByText(/\/ 1000/u)).toBeNull();
    await fireEvent.changeText(noteField(), 'a'.repeat(950));
    expect(screen.getByText('950 / 1000')).toBeOnTheScreen();
    expect(screen.getByLabelText('950 of 1000 characters')).toBeOnTheScreen();
  });

  it('never logs the note', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => undefined),
    );
    const secret = 'PRIVATE-NOTE-TEXT';
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    await fireEvent.changeText(noteField(), secret);
    await fireEvent.press(send());
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(secret);
      spy.mockRestore();
    }
  });
});

describe('ReportSheet, the send states', () => {
  it('sending: Send report is busy and ignores a press; every other control waits', async () => {
    const p = props();
    let setStatus: (status: ReportSheetProps['status']) => void = () => undefined;
    // The status comes from the caller while the step is the sheet's own: the form is open, then it sends.
    function Harness() {
      const [status, set] = useState<ReportSheetProps['status']>('idle');
      setStatus = set;
      return <ReportSheet {...p} status={status} />;
    }
    await renderWithI18n(<Harness />);
    await openStep2('Other');
    await act(() => setStatus('sending'));
    expect(send()).toBeBusy();
    expect(send()).toBeDisabled();
    await fireEvent.press(send());
    expect(p.onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(alsoBlock()).toBeDisabled();
    expect(noteField().props.editable).toBe(false);
  });

  it('error: a red strip says so, the form stays and Send report tries again', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Other');
    expect(screen.getByText("Couldn't send your report. Try again.")).toBeOnTheScreen();
    expect(send()).toBeEnabled();
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('rate limited: its own line, not the failure line, and nothing to send', async () => {
    const p = props({ status: 'rate_limited' });
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Other');
    expect(
      screen.getByText("You've sent too many reports today. Try again tomorrow."),
    ).toBeOnTheScreen();
    expect(screen.queryByText("Couldn't send your report. Try again.")).toBeNull();
    expect(send()).toBeDisabled();
    await fireEvent.press(send());
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it('idle: no strip', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2('Other');
    expect(screen.queryByTestId('report-status')).toBeNull();
  });
});

describe('ReportSheet, the words', () => {
  it('never says "student", on either step', async () => {
    await renderWithI18n(<ReportSheet {...props({ showPaymentCategory: true })} />);
    expect(visibleTexts().join(' ')).not.toMatch(/student/iu);
    await openStep2('Other');
    expect(visibleTexts().join(' ')).not.toMatch(/student/iu);
  });

  it('keeps a long full name whole in the title, the checkbox and the line', async () => {
    const name = 'Anne-Marie Haddad-Abi Nader Khoury de la Source';
    await renderWithI18n(<ReportSheet {...props({ subjectName: name })} />);
    expect(screen.getByRole('header', { name: `Report ${name}` })).toBeOnTheScreen();
    await openStep2('Other');
    expect(screen.getByRole('checkbox', { name: `Also block ${name}` })).toBeOnTheScreen();
    expect(
      screen.getByText(`A moderator reviews every report. ${name} isn't told who reported.`),
    ).toBeOnTheScreen();
  });
});

describe('ReportSheet, the choice to attach the conversation (B39 part 3b)', () => {
  const LABEL = `Attach my messages with ${NAME}`;
  const attach = () => screen.getByRole('checkbox', { name: LABEL });

  it('offers it on step 2 only, ticked, when the caller allows it', async () => {
    await renderWithI18n(<ReportSheet {...props({ canAttachConversation: true })} />);
    expect(screen.queryByRole('checkbox', { name: LABEL })).toBeNull();
    await openStep2('Other');
    expect(attach()).toBeChecked();
    expectTouchTarget(attach());
  });

  it('sends the choice with the report, and unticking sends false', async () => {
    const p = props({ canAttachConversation: true });
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Other');
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenLastCalledWith({
      category: 'other',
      note: null,
      alsoBlock: false,
      includeConversation: true,
    });
    await fireEvent.press(attach());
    expect(attach()).not.toBeChecked();
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenLastCalledWith({
      category: 'other',
      note: null,
      alsoBlock: false,
      includeConversation: false,
    });
  });

  it('is not offered, and never sent as true, when the caller does not allow it (the default)', async () => {
    const p = props();
    await renderWithI18n(<ReportSheet {...p} />);
    await openStep2('Other');
    expect(screen.queryByRole('checkbox', { name: LABEL })).toBeNull();
    await fireEvent.press(send());
    expect(p.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ includeConversation: false }),
    );
  });

  it('starts ticked again after Back and a new category', async () => {
    await renderWithI18n(<ReportSheet {...props({ canAttachConversation: true })} />);
    await openStep2('Other');
    await fireEvent.press(attach());
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await openStep2('Harassment or threats');
    expect(attach()).toBeChecked();
  });

  it('is disabled while sending', async () => {
    await renderWithI18n(
      <ReportSheet {...props({ canAttachConversation: true, status: 'sending' })} />,
    );
    await openStep2('Other');
    expect(attach()).toBeDisabled();
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys sending the report and says why', async () => {
    await renderWithI18n(<ReportSheet {...props()} />);
    await openStep2(CATEGORIES[0]?.[0] ?? '');
    expect(send()).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});
