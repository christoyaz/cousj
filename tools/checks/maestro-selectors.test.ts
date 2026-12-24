import { describe, expect, it } from 'vitest';
import { catalogue, problems, repoInputs, selectors, type Inputs } from './maestro-selectors.ts';

const SOURCE = `
  <View testID="welcome.signIn" />;
  <Sheet testID="live-consent" />;
  <Button testID={\`\${testID}-confirm\`} />;
  <Row testID={\`trips.row.\${trip.id}\`} />;
  const title = t('home.title');
  navigate('requests');
`;
const STRINGS = {
  'trip.start': 'Start trip',
  'trips.row.seat': 'Asks for a seat',
  'report.sent': 'Report sent. {{name}} is blocked.',
  'person.verified': 'Verified',
  'card.a11y': '{{line}}.',
  'route.line': '{{place}} to {{campus}}',
  'console.only': 'Audit log',
  'seats.one': '{{count}} request',
  'route.from': 'From {{campus}}',
};

const inputs = (flow: string, allow: Inputs['allow'] = []): Inputs => ({
  flows: { 'e2e/maestro/a.yaml': `appId: x\n---\n${flow}\n` },
  catalogue: catalogue([SOURCE], STRINGS),
  allow,
});

describe('selectors', () => {
  it('reads ids and texts from commands, conditions and nested selectors, not typed input', () => {
    const flow = [
      'appId: x',
      '---',
      "- tapOn: 'Start trip'",
      '- assertVisible:',
      "    id: 'welcome.signIn'",
      '- extendedWaitUntil:',
      '    visible:',
      "      text: 'Verified'",
      '- runFlow:',
      '    when:',
      "      notVisible: { id: 'live-consent' }",
      "    commands: [{ tapOn: { id: 'a', below: 'B' } }]",
      "- inputText: 'typed words'",
    ].join('\n');
    expect(selectors(flow)).toEqual([
      { kind: 'text', value: 'Start trip' },
      { kind: 'id', value: 'welcome.signIn' },
      { kind: 'text', value: 'Verified' },
      { kind: 'id', value: 'live-consent' },
      { kind: 'id', value: 'a' },
      { kind: 'text', value: 'B' },
    ]);
  });
});

describe('problems', () => {
  it.each([
    "- tapOn: { id: 'welcome.signIn' }",
    "- tapOn: { id: 'live-consent-confirm' }",
    "- tapOn: { id: 'trips\\.row\\..*' }",
    "- tapOn: 'start trip'",
    "- tapOn: '2 request'",
    "- tapOn: '.*Asks for a seat.*'",
    "- tapOn: 'Report sent\\. .* is blocked\\.'",
    "- tapOn: \"${typeof NAME !== 'undefined' && NAME || 'Start trip'}\"",
  ])('accepts %s', (flow) => {
    expect(problems(inputs(flow))).toEqual([]);
  });

  it.each([
    ["- tapOn: { id: 'welcome.signOut' }", 'welcome.signOut'],
    ["- tapOn: { id: 'gone-confirm' }", 'gone-confirm'],
    ["- tapOn: 'Begin trip'", 'Begin trip'],
    ["- tapOn: 'Start'", 'Start'],
    ["- tapOn: '.*Asks for two seats.*'", 'Asks for two seats'],
    ["- tapOn: { id: 'welcome.signIn|gone' }", 'gone'],
    ["- tapOn: 'Go to Home'", 'Go to Home'],
    ["- tapOn: 'Gone words.'", 'Gone words.'],
    ["- tapOn: { id: 'home.title' }", 'home.title'],
    ["- tapOn: { id: 'requests' }", 'requests'],
    ["- tapOn: 'trip.*'", 'trip.*'],
    ["- tapOn: 'Audit log'", 'Audit log'],
    ["- tapOn: 'Withdraw request'", 'Withdraw request'],
    ["- tapOn: 'From your start'", 'From your start'],
    ["- tapOn: '(Start trip|Gone words)'", 'Gone words'],
    ["- swipe: { from: { id: 'gone-zz' }, direction: LEFT }", 'gone-zz'],
    ["- tapOn: { containsDescendants: [{ id: 'gone-zz' }] }", 'gone-zz'],
  ])('refuses %s', (flow, value) => {
    expect(problems(inputs(flow))).toEqual([expect.stringContaining(value)]);
  });

  it('checks a value a flow hands to another as its selector', () => {
    const flows = {
      'e2e/maestro/common/open.yaml': 'appId: x\n---\n- tapOn: { id: "${WAIT_ID}" }\n',
      'e2e/maestro/a.yaml':
        "appId: x\n---\n- runFlow: { file: common/open.yaml, env: { WAIT_ID: 'gone.id' } }\n",
    };
    expect(problems({ ...inputs(''), flows })).toEqual([expect.stringContaining('gone.id')]);
  });

  it('checks a value handed to a variable that has a default', () => {
    const open = `- tapOn:\n    id: "\${typeof WAIT_ID !== 'undefined' && WAIT_ID || 'welcome.signIn'}"`;
    const flows = {
      'e2e/maestro/common/open.yaml': `appId: x\n---\n${open}\n`,
      'e2e/maestro/a.yaml':
        "appId: x\n---\n- runFlow: { file: common/open.yaml, env: { WAIT_ID: 'gone.id' } }\n",
    };
    expect(problems({ ...inputs(''), flows })).toEqual([expect.stringContaining('gone.id')]);
  });

  it('accepts words the flow typed, quoted or not', () => {
    const flow = "- inputText: hello there\n- assertVisible: 'hello there'";
    expect(problems(inputs(flow))).toEqual([]);
  });

  it('takes seed data from the allow list, and refuses an entry nothing needs', () => {
    const flow = "- tapOn: 'Jad Tannous, Asks for a seat.*'";
    const allow = [{ value: 'Jad Tannous', why: 'a seed persona' }];
    expect(problems(inputs(flow))).toHaveLength(1);
    expect(problems(inputs(flow, allow))).toEqual([]);
    expect(problems(inputs("- tapOn: 'Start trip'", allow))).toEqual([
      expect.stringContaining('nothing needs'),
    ]);
  });

  it('refuses an allow list entry without a reason', () => {
    const allow = [{ value: 'Jad Tannous', why: ' ' }];
    expect(problems(inputs("- tapOn: 'Jad Tannous'", allow))).toEqual([
      expect.stringContaining('no reason'),
    ]);
  });

  // It parses every source of the app, which takes over 5 s under coverage beside the other suites on CI's runner.
  it('finds every id and text of the repository flows', { timeout: 30_000 }, () => {
    expect(problems(repoInputs())).toEqual([]);
  });
});
