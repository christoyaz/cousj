// notify-dispatch's work (03 §3.20 steps 3-4, 01 §10.1; BUILD-STEPS B13 Done-when (1): dispatch,
// idempotency, dead-token pruning), against the in-memory svc and FakePushProvider. Fictitious tokens only.
import assert from 'node:assert/strict';
import en from '../../../packages/i18n/en.json' with { type: 'json' };
import { FakePushProvider, PushSendError } from '../../../packages/push/src/index.ts';
import { MemorySvc } from '../_shared/testing/memory-svc.ts';
import { PUSH_KEYS, pushChannel } from '../_shared/push-text.ts';
import { dispatch, MAX_PARALLEL } from './dispatch.ts';

const token = (name: string): string => `ExponentPushToken[b13b-${name}]`;
const catalogue: Record<string, string> = en;

Deno.test(
  'sends the generic lock-screen text and the ids only, then marks the row sent with its tickets',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('maya', [token('maya-phone'), token('maya-tablet')]);
    const row = svc.addRow('maya');
    const summary = await dispatch(svc, provider);
    assert.deepEqual(summary, { claimed: 1, sent: 1, failed: 0, dead: 0, pruned: 0, skipped: 0 });
    assert.equal(provider.accepted.length, 2);
    for (const { message } of provider.accepted) {
      assert.deepEqual(Object.keys(message).sort(), [
        'body',
        'channelId',
        'data',
        'priority',
        'title',
        'to',
      ]);
      assert.equal(message.title, 'Ride request');
      assert.equal(message.body, 'You have a new ride request');
      // B34: Android files it in the app's requests channel (05 §10.2 step 1).
      assert.equal(message.channelId, 'requests');
      assert.deepEqual(message.data, {
        type: 'request.created',
        id: row.notification_id,
        url: row.deep_link,
      });
      assert.equal(message.priority, 'high');
    }
    assert.equal(row.status, 'sent');
    assert.deepEqual(
      row.tickets,
      provider.accepted.map((entry, index) => ({
        id: entry.ticketId,
        token_id: svc.tokens.get('maya')?.[index]?.id,
      })),
    );
  },
);

Deno.test(
  'every generic key of 03 §3.20 has its English text, and a normal or low row sends priority normal',
  async () => {
    assert.equal(PUSH_KEYS.length, 11);
    for (const key of PUSH_KEYS) assert.equal(typeof catalogue[key], 'string', key);
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('karim', [token('karim')]);
    svc.addRow('karim', { generic_key: 'push.rating', priority: 'low', deep_link: null });
    svc.addRow('karim', { generic_key: 'push.trip_update', priority: 'normal' });
    await dispatch(svc, provider);
    assert.deepEqual(
      provider.accepted.map(({ message }) => [
        message.body,
        message.priority,
        Object.keys(message.data).length,
        message.channelId,
      ]),
      [
        ['How was your trip?', 'normal', 2, 'trip_updates'],
        ['Your trip has an update', 'normal', 3, 'trip_updates'],
      ],
    );
  },
);

Deno.test('B34: every generic key, at every priority, sends the channel of its kind', async () => {
  const svc = new MemorySvc();
  const provider = new FakePushProvider();
  svc.addRecipient('karim', [token('karim')]);
  const priorities = ['high', 'normal', 'low'] as const;
  for (const key of PUSH_KEYS) {
    for (const priority of priorities) svc.addRow('karim', { generic_key: key, priority });
  }
  await dispatch(svc, provider);
  assert.equal(provider.accepted.length, PUSH_KEYS.length * priorities.length);
  for (const { message } of provider.accepted) {
    const key = PUSH_KEYS.find((candidate) => catalogue[candidate] === message.body);
    assert.notEqual(key, undefined, message.body);
    assert.equal(message.channelId, pushChannel(key ?? ''), key);
  }
});

Deno.test(
  "B34: a trip's row says its day and time in Beirut time, with a title, and nothing else",
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('karim', [token('karim')]);
    svc.addRow('karim', {
      generic_key: 'push.trip_update',
      type: 'request.accepted',
      trip_at: '2026-12-28T05:30:00+00:00',
      role: 'passenger',
    });
    svc.addRow('karim', {
      generic_key: 'push.message',
      type: 'message.created',
      trip_at: '2026-12-28T05:30:00+00:00',
      role: 'driver',
    });
    svc.addRow('karim', { generic_key: 'push.wallet', trip_at: '2026-12-28T05:30:00+00:00' });
    await dispatch(svc, provider);
    assert.deepEqual(
      provider.accepted.map(({ message }) => [message.title, message.body]),
      [
        ['Trip update', 'Your Mon 07:30 trip has an update'],
        ['New message', 'From a passenger, Mon 07:30 trip'],
        ['Wallet update', 'Wallet update'],
      ],
    );
    // The time and role stay out of the data the app reads: only type, notification id and link.
    for (const { message } of provider.accepted)
      assert.deepEqual(Object.keys(message.data).sort(), ['id', 'type', 'url']);
  },
);

Deno.test('a row whose key has no catalogue text sends nothing and is dead', async () => {
  const svc = new MemorySvc();
  const provider = new FakePushProvider();
  svc.addRecipient('lina', [token('lina')]);
  const row = svc.addRow('lina', { generic_key: 'push.unknown' });
  const summary = await dispatch(svc, provider);
  assert.equal(provider.sendSizes.length, 0);
  assert.equal(summary.dead, 1);
  assert.deepEqual([row.status, row.last_error], ['dead', 'unknown_key']);
});

Deno.test(
  'claims at most 100 rows, sends at most 100 messages a request and at most 6 requests at once',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    provider.delayMs = 20;
    svc.addRecipient(
      'many',
      Array.from({ length: 7 }, (_, index) => token(`device-${String(index)}`)),
    );
    for (let index = 0; index < 250; index += 1) svc.addRow('many');
    const summary = await dispatch(svc, provider);
    assert.equal(summary.claimed, 250);
    assert.equal(summary.sent, 250);
    assert.equal(svc.calls.claim, 4); // 100, 100, 50, then an empty claim
    assert.ok(provider.sendSizes.every((size) => size <= 100));
    assert.equal(provider.accepted.length, 250 * 7);
    assert.equal(provider.maxInFlight, MAX_PARALLEL);
  },
);

Deno.test(
  'a whole send that fails with 429, 5xx or a network error is retried; another 4xx is dead',
  async () => {
    for (const [failure, status, error] of [
      [new PushSendError('http_503', true), 'failed', 'http_503'],
      [new PushSendError('http_429', true), 'failed', 'http_429'],
      [new PushSendError('network', true), 'failed', 'network'],
      [new PushSendError('http_400', false), 'dead', 'http_400'],
    ] as const) {
      const svc = new MemorySvc();
      const provider = new FakePushProvider();
      provider.failNext.push(failure);
      svc.addRecipient('omar', [token('omar')]);
      const row = svc.addRow('omar');
      await dispatch(svc, provider);
      assert.deepEqual([row.status, row.last_error], [status, error]);
      assert.equal(provider.accepted.length, 0);
    }
  },
);

Deno.test(
  'DeviceNotRegistered prunes the token once; the row is sent when another device got it, else dead',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    provider.deadTokens.add(token('old-phone'));
    svc.addRecipient('maya', [token('old-phone'), token('new-phone')]);
    svc.addRecipient('rami', [token('old-phone-too')]);
    provider.deadTokens.add(token('old-phone-too'));
    const both = svc.addRow('maya');
    const again = svc.addRow('maya');
    const only = svc.addRow('rami');
    const summary = await dispatch(svc, provider);
    assert.deepEqual([both.status, both.tickets.length, again.status], ['sent', 1, 'sent']);
    assert.deepEqual([only.status, only.last_error], ['dead', 'ticket:DeviceNotRegistered']);
    assert.deepEqual(svc.pruned.sort(), [token('old-phone'), token('old-phone-too')].sort());
    assert.equal(summary.pruned, 2);
    assert.deepEqual(
      svc.tokens.get('maya')?.map((entry) => entry.token),
      [token('new-phone')],
    );
  },
);

Deno.test('a MessageRateExceeded ticket is retried; another ticket error is dead', async () => {
  const svc = new MemorySvc();
  const provider = new FakePushProvider();
  provider.ticketErrors.set(token('busy'), 'MessageRateExceeded');
  provider.ticketErrors.set(token('big'), 'MessageTooBig');
  svc.addRecipient('busy', [token('busy')]);
  svc.addRecipient('big', [token('big')]);
  const busy = svc.addRow('busy');
  const big = svc.addRow('big');
  await dispatch(svc, provider);
  assert.deepEqual([busy.status, busy.last_error], ['failed', 'ticket:MessageRateExceeded']);
  assert.deepEqual([big.status, big.last_error], ['dead', 'ticket:MessageTooBig']);
});

Deno.test(
  '50 sends that all fail once, then are retried, reach each device exactly once (0 duplicates)',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('maya', [token('maya')]);
    for (let index = 0; index < 50; index += 1) svc.addRow('maya');
    provider.failNext.push(new PushSendError('http_503', true));
    const first = await dispatch(svc, provider);
    assert.deepEqual([first.claimed, first.failed, provider.accepted.length], [50, 50, 0]);
    svc.passBackOff();
    // Two dispatchers woken together (the trigger and the sweep) share the retry, never a row.
    const [a, b] = await Promise.all([dispatch(svc, provider), dispatch(svc, provider)]);
    assert.equal(a.sent + b.sent, 50);
    const perNotification = new Map<string, number>();
    for (const { message } of provider.accepted) {
      const id = message.data['id'] ?? '';
      perNotification.set(id, (perNotification.get(id) ?? 0) + 1);
    }
    assert.equal(perNotification.size, 50);
    assert.ok([...perNotification.values()].every((count) => count === 1));
    assert.ok(svc.rows.every((row) => row.status === 'sent' && row.attempts === 2));
  },
);

Deno.test(
  'a retried mark and the late mark of a claim the sweep reset change nothing',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    provider.delayMs = 30;
    svc.addRecipient('nour', [token('nour')]);
    const row = svc.addRow('nour');
    const slow = dispatch(svc, provider, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    svc.resetStuck(); // the sweep: stuck in sending
    const second = await dispatch(svc, provider, 1);
    const first = await slow;
    assert.equal(second.sent, 1);
    assert.equal(first.skipped, 1); // the first claim's attempt is stale
    assert.deepEqual([row.status, row.attempts], ['sent', 2]);
    assert.deepEqual(await svc.mark([{ id: row.id, attempt: 2, ok: true, tickets: [] }]), {
      marked: 0,
      skipped: 1,
    });
  },
);

Deno.test(
  'a recipient with no token left is cancelled by the claim and nothing is sent',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('gone', []);
    const row = svc.addRow('gone');
    const summary = await dispatch(svc, provider);
    assert.deepEqual([summary.claimed, row.status, provider.sendSizes.length], [0, 'cancelled', 0]);
  },
);

// Round 1, /code-review high (B13b): the mark, the chunk-wide refusal and the counts.

Deno.test(
  'a mark that fails once is retried: no row is left sending, so none is pushed twice',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    for (const name of ['maya', 'rami', 'karim']) {
      svc.addRecipient(name, [token(name)]);
      svc.addRow(name);
    }
    const mark = svc.mark.bind(svc);
    let failures = 1;
    svc.mark = (results) => {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('svc.outbox_mark: HTTP 503'));
      }
      return mark(results);
    };
    await dispatch(svc, provider);
    assert.deepEqual(
      svc.rows.map((row) => row.status),
      ['sent', 'sent', 'sent'],
    );
    svc.resetStuck(); // the sweep finds nothing stuck
    await dispatch(svc, provider);
    assert.equal(provider.accepted.length, 3);
  },
);

Deno.test(
  'the dead tokens of a round are pruned even when its mark keeps failing, and the round still throws',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    provider.deadTokens.add(token('old-phone'));
    svc.addRecipient('maya', [token('old-phone'), token('new-phone')]);
    svc.addRow('maya');
    svc.mark = () => Promise.reject(new Error('svc.outbox_mark: HTTP 503'));
    await assert.rejects(dispatch(svc, provider));
    assert.deepEqual(svc.pruned, [token('old-phone')]);
  },
);

Deno.test(
  'a ticket outbox_mark would refuse, or more than 100 tickets, never poisons the other rows of the claim',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('odd', [token('odd')]);
    svc.addRecipient(
      'crowd',
      Array.from({ length: 101 }, (_, index) => token(`crowd-${String(index)}`)),
    );
    svc.addRecipient('maya', [token('maya')]);
    const odd = svc.addRow('odd');
    const crowd = svc.addRow('crowd');
    const maya = svc.addRow('maya');
    const send = provider.send.bind(provider);
    provider.send = async (batch) =>
      (await send(batch)).map((ticket, index) =>
        ticket.status === 'ok' && batch[index]?.to === token('odd')
          ? { status: 'ok', id: 'not a ticket id!' }
          : ticket,
      );
    await dispatch(svc, provider);
    assert.deepEqual([odd.status, crowd.status, maya.status], ['sent', 'sent', 'sent']);
    assert.deepEqual(odd.tickets, []);
    assert.equal(crowd.tickets.length, 100);
    assert.equal(maya.tickets.length, 1);
  },
);

Deno.test(
  'a request refused as a whole with a 4xx is split, so only the message it refuses is dead',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    for (const name of ['maya', 'rami', 'karim', 'lina']) svc.addRecipient(name, [token(name)]);
    provider.refuseWith.set(token('rami'), new PushSendError('http_400', false));
    const rows = ['maya', 'rami', 'karim', 'lina'].map((name) => svc.addRow(name));
    const summary = await dispatch(svc, provider);
    assert.deepEqual(
      rows.map((row) => [row.status, row.last_error]),
      [
        ['sent', null],
        ['dead', 'http_400'],
        ['sent', null],
        ['sent', null],
      ],
    );
    assert.deepEqual([summary.sent, summary.dead], [3, 1]);
    assert.equal(provider.accepted.length, 3);
  },
);

Deno.test(
  'the counts are those of the marks outbox_mark applied, not of the stale ones',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    provider.delayMs = 30;
    svc.addRecipient('nour', [token('nour')]);
    svc.addRow('nour');
    const slow = dispatch(svc, provider, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    svc.resetStuck();
    const second = await dispatch(svc, provider, 1);
    const first = await slow;
    assert.deepEqual(first, { claimed: 1, sent: 0, failed: 0, dead: 0, pruned: 0, skipped: 1 });
    assert.deepEqual(second, { claimed: 1, sent: 1, failed: 0, dead: 0, pruned: 0, skipped: 0 });
  },
);

// Round 2, an independent Claude reviewer and /security-review (B13b): the split's cost and its codes, the
// count of a retried mark, and the prune of a round whose marks and prunes fail.

Deno.test(
  'a token whose message is refused alone while its request-mates were taken is pruned, so the split is paid once',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    const bad = ['a', 'b', 'c'].map((name) => token(`mallory-${name}`));
    svc.addRecipient('mallory', bad);
    for (const entry of bad) provider.refuseWith.set(entry, new PushSendError('http_400', false));
    const others = ['maya', 'rami', 'karim', 'lina', 'omar'];
    for (const name of others) svc.addRecipient(name, [token(name)]);
    const first = ['mallory', ...others].map((name) => svc.addRow(name));
    const summary = await dispatch(svc, provider, 1);
    assert.deepEqual(
      first.map((row) => [row.status, row.last_error]),
      [['dead', 'http_400'], ...others.map(() => ['sent', null])],
    );
    assert.deepEqual(svc.pruned.sort(), [...bad].sort());
    assert.equal(summary.pruned, 3);
    assert.deepEqual(svc.tokens.get('mallory'), []);
    const before = provider.sendSizes.length;
    for (const name of others) svc.addRow(name);
    await dispatch(svc, provider, 1);
    assert.deepEqual(provider.sendSizes.slice(before), [5]);
  },
);

Deno.test(
  'a 400 that refuses every request, or a lone message with no request-mate taken, prunes nothing',
  async () => {
    for (const names of [['maya'], ['maya', 'rami', 'karim', 'lina']]) {
      const svc = new MemorySvc();
      const provider = new FakePushProvider();
      for (const name of names) svc.addRecipient(name, [token(name)]);
      const rows = names.map((name) => svc.addRow(name));
      provider.send = () => Promise.reject(new PushSendError('http_400', false));
      const summary = await dispatch(svc, provider, 1);
      assert.deepEqual(svc.pruned, []);
      assert.equal(summary.pruned, 0);
      assert.ok(rows.every((row) => row.status === 'dead' && row.last_error === 'http_400'));
    }
  },
);

// Cross-check of the round 2 fixes (B13b): a request-level 400 that clears partway through the split is not
// the lone message's own refusal, so it never prunes a valid token.

Deno.test(
  'a request-level 400 that clears partway through the split prunes no valid token: each lone refusal is sent once more',
  async () => {
    for (const refusals of [3, 4]) {
      const svc = new MemorySvc();
      const provider = new FakePushProvider();
      const names = ['maya', 'rami', 'karim', 'lea'];
      for (const name of names) svc.addRecipient(name, [token(name)]);
      const rows = names.map((name) => svc.addRow(name));
      for (let index = 0; index < refusals; index += 1)
        provider.failNext.push(new PushSendError('http_400', false));
      const summary = await dispatch(svc, provider, 1);
      assert.deepEqual(
        svc.pruned,
        [],
        `${String(refusals)} refusals: pruned ${JSON.stringify(svc.pruned)}`,
      );
      assert.deepEqual(
        [summary.sent, summary.dead, summary.pruned],
        [4, 0, 0],
        `${String(refusals)} refusals`,
      );
      assert.ok(
        rows.every((row) => row.status === 'sent'),
        `${String(refusals)} refusals`,
      );
    }
  },
);

Deno.test(
  'a 404, 405 or 408 refusal of the whole request is not split: one request, not 2n-1',
  async () => {
    for (const code of ['http_404', 'http_405', 'http_408']) {
      const svc = new MemorySvc();
      const provider = new FakePushProvider();
      const names = Array.from({ length: 10 }, (_, index) => `member-${String(index)}`);
      for (const name of names) svc.addRecipient(name, [token(name)]);
      const rows = names.map((name) => svc.addRow(name));
      let calls = 0;
      provider.send = () => {
        calls += 1;
        return Promise.reject(new PushSendError(code, false));
      };
      const summary = await dispatch(svc, provider, 1);
      assert.equal(calls, 1, code);
      assert.deepEqual([summary.dead, summary.pruned], [10, 0], code);
      assert.ok(
        rows.every((row) => row.status === 'dead' && row.last_error === code),
        code,
      );
    }
  },
);

Deno.test('a 413 refusal is still split, so only the message it refuses is dead', async () => {
  const svc = new MemorySvc();
  const provider = new FakePushProvider();
  for (const name of ['maya', 'rami', 'karim']) svc.addRecipient(name, [token(name)]);
  provider.refuseWith.set(token('rami'), new PushSendError('http_413', false));
  const rows = ['maya', 'rami', 'karim'].map((name) => svc.addRow(name));
  await dispatch(svc, provider, 1);
  assert.deepEqual(
    rows.map((row) => row.status),
    ['sent', 'dead', 'sent'],
  );
});

Deno.test(
  'a mark applied whose answer was lost counts as sent when its retry finds the row moved, not as skipped',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    svc.addRecipient('nour', [token('nour')]);
    const row = svc.addRow('nour');
    const mark = svc.mark.bind(svc);
    let lost = 1;
    svc.mark = async (results) => {
      const answer = await mark(results);
      if (lost > 0) {
        lost -= 1;
        throw new Error('svc.outbox_mark: the answer was lost');
      }
      return answer;
    };
    const summary = await dispatch(svc, provider, 1);
    assert.equal(row.status, 'sent');
    assert.deepEqual(summary, { claimed: 1, sent: 1, failed: 0, dead: 0, pruned: 0, skipped: 0 });
  },
);

Deno.test(
  'every dead token of a round is tried when a prune fails too, and the round throws the mark failure',
  async () => {
    const svc = new MemorySvc();
    const provider = new FakePushProvider();
    for (const name of ['maya', 'karim']) {
      provider.deadTokens.add(token(`${name}-dead`));
      svc.addRecipient(name, [token(`${name}-dead`), token(`${name}-good`)]);
      svc.addRow(name);
    }
    const tried: string[] = [];
    svc.mark = () => Promise.reject(new Error('MARK 503'));
    svc.prune = (dead) => {
      tried.push(dead);
      return Promise.reject(new Error('PRUNE 503'));
    };
    await assert.rejects(dispatch(svc, provider, 1), /MARK 503/);
    assert.deepEqual(tried.sort(), [token('karim-dead'), token('maya-dead')].sort());
  },
);
