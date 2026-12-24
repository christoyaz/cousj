// The two ban-key checks of infra/scripts/deploy.sh (B40, rule B8), their SQL taken from the script and run on the
// running local stack as its psql_as does (supabase_admin). Every case runs in a transaction that never commits.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { DB_CONTAINER } from '../security/db.ts';

const DEPLOY = read('infra/scripts/deploy.sh');
/** The quoted heredoc of the script that holds `marker`. */
function block(marker: string): string {
  const found = [...DEPLOY.matchAll(/<<'SQL'\n([\s\S]*?)\nSQL\n/g)].filter((m) =>
    m[1]?.includes(marker),
  );
  expect(found).toHaveLength(1);
  return found[0]?.[1] ?? '';
}

function run(script: string): { ok: boolean; out: string } {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-X', '-U', 'supabase_admin', '-d', 'postgres'];
  try {
    const out = execFileSync('docker', [...args, '-qAt', '-v', 'ON_ERROR_STOP=1'], {
      input: script,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { ok: true, out: out.trim() };
  } catch (error) {
    return { ok: false, out: (error as { stderr?: string }).stderr ?? '' };
  }
}

const entry = "select vault.create_secret('fictitious-old-key', 'ban_hash_key');";
const ban = `set local session_replication_role = replica;
insert into private.banned_subjects (subject_hash, action_id)
values (decode(repeat('01', 32), 'hex'), gen_random_uuid());`;
/** A clean start inside the transaction, whatever the local database holds. */
const start = (setup: string): string => `begin;
delete from private.banned_subjects; delete from vault.secrets where name = 'ban_hash_key';
${setup}`;

describe('deploy.sh: the ban-key check', () => {
  const check = block('has_list');
  // The last line is the check's answer (the set-up prints the new entry's id before it).
  const answer = (setup: string, key: string) => {
    const result = run(`${start(setup)}\n\\set ban_key '${key}'\n${check}\nrollback;`);
    return { ok: result.ok, out: result.out.split('\n').at(-1) };
  };

  it.each([
    ['no ban, no Vault entry', '', 'fictitious-new-key', 'f'],
    ['no ban, another key', entry, 'fictitious-new-key', 'f'],
    ['a ban, the same key', `${entry}${ban}`, 'fictitious-old-key', 'f'],
    ['a ban, another key', `${entry}${ban}`, 'fictitious-new-key', 't'],
    ['a ban, no Vault entry', ban, 'fictitious-new-key', 'f'],
    ['no ban list yet', 'drop table private.banned_subjects cascade;', 'fictitious-new-key', 'f'],
  ])('%s', (_name, setup, key, expected) => {
    expect(answer(setup, key)).toEqual({ ok: true, out: expected });
  });
});

describe('deploy.sh: the Vault write', () => {
  const write = block('vault.update_secret');
  // The script's own transaction is left open, then rolled back: its `begin` only warns inside this one.
  const attempt = (setup: string, key: string) =>
    run(`${start(setup)}
\\set fn_url 'http://functions:9000'
\\set fn_secret 'fictitious-functions-secret'
\\set ban_key '${key}'
${write.replace(/^commit;$/m, '')}
select decrypted_secret from vault.decrypted_secrets where name = 'ban_hash_key';
rollback;`);

  // One session cannot race: the order of the statements is checked, so the lock and its transaction stay.
  it('locks the ban list in one transaction, from before the check until after the write', () => {
    const steps = [
      /^begin;$/m,
      /^lock table private\.banned_subjects in share mode;$/m,
      /ban_key_changed_with_bans/,
      /vault\.update_secret/,
      /vault\.create_secret/,
      /^commit;$/m,
    ].map((step) => write.search(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it('refuses another key when a ban stands, one placed after the first check included', () => {
    const result = attempt(`${entry}${ban}`, 'fictitious-new-key');
    expect(result.ok).toBe(false);
    expect(result.out).toContain('ban_key_changed_with_bans');
    expect(result.out).not.toContain('fictitious-new-key');
  });

  it.each([
    ['no ban, another key', entry, 'fictitious-new-key'],
    ['a ban, the same key', `${entry}${ban}`, 'fictitious-old-key'],
    ['a ban, no Vault entry', ban, 'fictitious-new-key'],
  ])('writes the key: %s', (_name, setup, key) => {
    const result = attempt(setup, key);
    expect(result.ok).toBe(true);
    expect(result.out.split('\n').at(-1)).toBe(key);
  });
});
