import { readShareCard } from '../share-card';

const mockCard = jest.fn();
jest.mock('@cousj/api-client', () => ({
  getTripShareCard: (...args: unknown[]) => mockCard(...args) as unknown,
}));
let mockTell: (event: string, session: { user: { id: string } } | null) => void;
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: (listener: typeof mockTell) => {
        mockTell = listener;
      },
    },
  }),
}));

const card = { ref: 'A280' };
const good = { data: card, error: null };
const refused = { data: null, error: { code: 'not_found' } };
const lost = { data: null, error: { code: 'network' } };

describe('the kept share card (05 §3.2)', () => {
  beforeEach(() => mockCard.mockReset());

  it('is not restored by an older read that answers after a refusal', async () => {
    let answerOld: (value: unknown) => void = () => undefined;
    mockCard.mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)));
    mockCard.mockResolvedValueOnce(refused);
    mockCard.mockResolvedValue(lost);
    const old = readShareCard('t1');
    await expect(readShareCard('t1')).resolves.toBeNull();
    answerOld(good);
    await expect(old).resolves.toBeNull();
    await expect(readShareCard('t1')).resolves.toBeNull();
  });

  // A session can go with no SIGNED_OUT (#209): another account's event must empty it too.
  it('is forgotten when another account signs in', async () => {
    mockCard.mockResolvedValueOnce(good);
    mockCard.mockResolvedValue(lost);
    await readShareCard('t2');
    mockTell('TOKEN_REFRESHED', { user: { id: 'u1' } });
    await expect(readShareCard('t2')).resolves.toBe(card);
    mockTell('SIGNED_IN', { user: { id: 'u2' } });
    await expect(readShareCard('t2')).resolves.toBeNull();
  });
});
