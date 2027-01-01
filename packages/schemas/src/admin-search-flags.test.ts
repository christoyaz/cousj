// admin_list_search_flags(p_day) answer (B50; 08 V-10): the members above the day's search threshold.
import { describe, expect, it } from 'vitest';
import { parseSearchFlags } from '../index.ts';

const ID = '00000000-0000-4000-8000-0000000000a1';
const answer = {
  day: '2026-12-31',
  threshold: 150,
  total: 2,
  rows: [
    { user_id: ID, display_name: 'Maya Khoury', searches: 412 },
    { user_id: ID, display_name: null, searches: 151 },
  ],
};

describe('parseSearchFlags', () => {
  it('reads the day, the threshold, the total and the rows', () => {
    expect(parseSearchFlags(answer)).toEqual(answer);
  });

  it('drops a key it does not name', () => {
    const extra = { ...answer, rows: [{ ...answer.rows[0], email: 'x@usj.test' }] };
    expect(parseSearchFlags(extra)?.rows[0]).not.toHaveProperty('email');
  });

  it.each([
    ['no rows', { ...answer, rows: undefined }],
    ['a day that is not a date', { ...answer, day: 'today' }],
    ['a negative count', { ...answer, total: -1 }],
  ])('refuses %s', (_name, body) => {
    expect(parseSearchFlags(body)).toBeNull();
  });
});
