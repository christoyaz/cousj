// ReasonDialog (design 06 §8.2, §5.4, §5.5, §13.2): a reason of 10 to 500 characters after trim with a
// counter, an optional message to the member of at most 300, quick-pick templates that stay editable, an
// optional typed confirmation, and a client_request_id made when the dialog opens and kept on retry.
// Queried by role and name (09 §4.10).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consoleI18n } from '../i18n';
import { ReasonDialog, type ReasonDialogProps, type ReasonResult } from './ReasonDialog';

afterEach(cleanup);

const t = consoleI18n.t.bind(consoleI18n);
const GOOD = 'Asked the passenger for cash twice';
const TITLE = 'Warn this member';
const CONFIRM = 'Warn';
const TEMPLATE = 'A template reason that is long enough';
const CONSEQUENCE = '2 trips will be cancelled';

/** The result of the n-th Confirm. */
function result(mock: { mock: { calls: [ReasonResult][] } }, n = 0): ReasonResult {
  const call = mock.mock.calls[n];
  if (call === undefined) throw new Error(`no call ${String(n)}`);
  return call[0];
}

function open(props: Partial<ReasonDialogProps> = {}) {
  const onConfirm = vi.fn<(result: ReasonResult) => void>();
  const view = render(
    <I18nextProvider i18n={consoleI18n}>
      <ReasonDialog
        open
        onOpenChange={() => {}}
        title={TITLE}
        confirmLabel={CONFIRM}
        onConfirm={onConfirm}
        {...props}
      />
    </I18nextProvider>,
  );
  return { onConfirm, view };
}

const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const confirm = () => screen.getByRole('button', { name: CONFIRM });

describe('ReasonDialog', () => {
  it('draws the confirm of what cannot be undone in red, and the others in navy (look B)', () => {
    open({ destructive: true });
    expect(confirm().className).toContain('bg-destructive');
    cleanup();
    open();
    expect(confirm().className).toContain('bg-primary');
  });

  it('sits on the dialog shadow, with large category radios (look B)', () => {
    open({ category: { legend: 'Category', options: [{ value: 'a', label: 'First' }] } });
    expect(screen.getByRole('dialog').className).toContain('shadow-dialog');
    const radio = screen.getByRole('radio', { name: 'First' });
    expect(radio.className).toContain('size-5');
    expect(radio.parentElement?.className).toContain('has-checked:bg-secondary');
  });

  it('is a labelled modal dialog', () => {
    open();
    expect(screen.getByRole('dialog', { name: TITLE })).toBeTruthy();
  });

  it('says what the reason must leave out, as the reason box description (08 §13.4)', () => {
    open();
    const described = (reasonBox().getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain(
      'Leave out e-mails, phone numbers and coordinates. Write dates as 2026-12-23.',
    );
  });

  it('keeps Confirm disabled until the trimmed reason has 10 characters', () => {
    open();
    fireEvent.change(reasonBox(), { target: { value: '   123456789   ' } });
    expect(confirm()).toHaveProperty('disabled', true);
    fireEvent.change(reasonBox(), { target: { value: ' 1234567890 ' } });
    expect(confirm()).toHaveProperty('disabled', false);
  });

  it('refuses a reason over 500 characters and shows the counter', () => {
    open();
    fireEvent.change(reasonBox(), { target: { value: 'x'.repeat(501) } });
    expect(confirm()).toHaveProperty('disabled', true);
    expect(screen.getByText(t('console.reason.counter', { count: 501, max: 500 }))).toBeTruthy();
  });

  it('sends the trimmed reason, no member message and the request id', () => {
    const { onConfirm } = open();
    fireEvent.change(reasonBox(), { target: { value: `  ${GOOD}  ` } });
    fireEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const sent = result(onConfirm);
    expect(sent.reason).toBe(GOOD);
    expect(sent.userMessage).toBeNull();
    expect(sent.clientRequestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('keeps one request id across retries while it stays open', () => {
    const { onConfirm } = open();
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    expect(result(onConfirm, 0).clientRequestId).toBe(result(onConfirm, 1).clientRequestId);
  });

  it('makes a new request id when it opens again', () => {
    const { onConfirm, view } = open();
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    fireEvent.click(confirm());
    const first = result(onConfirm).clientRequestId;
    const rerender = (isOpen: boolean) =>
      view.rerender(
        <I18nextProvider i18n={consoleI18n}>
          <ReasonDialog
            open={isOpen}
            onOpenChange={() => {}}
            title={TITLE}
            confirmLabel={CONFIRM}
            onConfirm={onConfirm}
          />
        </I18nextProvider>,
      );
    rerender(false);
    rerender(true);
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    fireEvent.click(confirm());
    expect(result(onConfirm, 1).clientRequestId).not.toBe(first);
  });

  it('offers the message to the member when asked, up to 300 characters', () => {
    const { onConfirm } = open({ allowUserMessage: true });
    const message = screen.getByRole('textbox', { name: t('console.reason.userMessage') });
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    fireEvent.change(message, { target: { value: 'y'.repeat(301) } });
    expect(confirm()).toHaveProperty('disabled', true);
    fireEvent.change(message, { target: { value: '  Please pay only in the app.  ' } });
    fireEvent.click(confirm());
    expect(result(onConfirm).userMessage).toBe('Please pay only in the app.');
  });

  it('has no member message box unless asked', () => {
    open();
    expect(screen.queryByRole('textbox', { name: t('console.reason.userMessage') })).toBeNull();
  });

  it('fills the reason from a template, which stays editable', () => {
    open({ templates: [TEMPLATE] });
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE }));
    expect(reasonBox()).toHaveProperty('value', TEMPLATE);
    fireEvent.change(reasonBox(), { target: { value: 'A template reason, edited by hand' } });
    expect(reasonBox()).toHaveProperty('value', 'A template reason, edited by hand');
  });

  it('asks for the typed confirmation word before Confirm', () => {
    open({ confirmWord: 'BAN' });
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    expect(confirm()).toHaveProperty('disabled', true);
    const word = screen.getByRole('textbox', {
      name: t('console.reason.typeToConfirm', { word: 'BAN' }),
    });
    fireEvent.change(word, { target: { value: 'ban' } });
    expect(confirm()).toHaveProperty('disabled', true);
    fireEvent.change(word, { target: { value: 'BAN' } });
    expect(confirm()).toHaveProperty('disabled', false);
  });

  it('disables Confirm while the mutation is pending (06 §5.5)', () => {
    open({ pending: true });
    fireEvent.change(reasonBox(), { target: { value: GOOD } });
    expect(confirm()).toHaveProperty('disabled', true);
  });

  it('cannot be closed while the mutation is pending, so a retry keeps its request id (review round 1)', () => {
    const onOpenChange = vi.fn<(open: boolean) => void>();
    render(
      <I18nextProvider i18n={consoleI18n}>
        <ReasonDialog
          open
          onOpenChange={onOpenChange}
          title={TITLE}
          confirmLabel={CONFIRM}
          onConfirm={() => {}}
          pending
        />
      </I18nextProvider>,
    );
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: t('console.reason.cancel') })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('gives focus back to the button that opened it (review round 2, 06 §8.3)', async () => {
    const OPEN = 'Open';
    function Harness() {
      const [isOpen, setOpen] = useState(false);
      return (
        <I18nextProvider i18n={consoleI18n}>
          <button type="button" onClick={() => setOpen(true)}>
            {OPEN}
          </button>
          <ReasonDialog
            open={isOpen}
            onOpenChange={setOpen}
            title={TITLE}
            confirmLabel={CONFIRM}
            onConfirm={() => {}}
          />
        </I18nextProvider>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: OPEN });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });

  it('shows the consequence summary', () => {
    open({ consequence: <p>{CONSEQUENCE}</p> });
    expect(screen.getByText(CONSEQUENCE)).toBeTruthy();
  });

  it('turns off autocomplete and turns on spellcheck in the text boxes (06 §5.4)', () => {
    open({ allowUserMessage: true });
    for (const box of [
      reasonBox(),
      screen.getByRole('textbox', { name: t('console.reason.userMessage') }),
    ]) {
      expect(box.getAttribute('autocomplete')).toBe('off');
      expect(box.getAttribute('spellcheck')).toBe('true');
    }
  });
});
