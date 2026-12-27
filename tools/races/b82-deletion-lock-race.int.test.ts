// B82, X6-7 (design 03 §3.19): closing a deleted member's wallet never waits for the ledger's lock. The deletion job
// deletes many members in one transaction and holds the audit chain's lock after the first, while the order everywhere
// else is ledger, then audit: waiting here could deadlock. A busy ledger refuses that one member instead, and the job
// takes them again on its next run. Fictitious member (id b82a0000-…), removed before and after. Needs the local stack.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_CONTAINER, psql } from '../security/db.ts';
import { withoutScheduledJobs } from './scheduled-jobs.ts';

const END = '@@B82-END@@';
const M = 'b82a0000-0000-4000-8000-000000000001';

class Session {
  private readonly proc: ChildProcessWithoutNullStreams;
  private out = '';
  private err = '';
  private waiting: ((text: string) => void) | null = null;

  readonly name: string;

  constructor(name: string) {
    this.name = name;
    this.proc = spawn('docker', [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAtX',
    ]);
    this.proc.stdout.setEncoding('utf8');
    this.proc.stderr.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => {
      this.out += chunk;
      const at = this.out.indexOf(END);
      if (at >= 0 && this.waiting !== null) {
        const text = this.out.slice(0, at).trim();
        this.out = this.out.slice(at + END.length).replace(/^\r?\n/, '');
        const resolve = this.waiting;
        this.waiting = null;
        resolve(text);
      }
    });
    this.proc.stderr.on('data', (chunk: string) => {
      this.err += chunk;
    });
  }

  /** Sends SQL; resolves with what it printed, or rejects with what it wrote to stderr. */
  run(sql: string): Promise<string> {
    if (this.waiting !== null) throw new Error(`${this.name}: a run is still pending`);
    return new Promise((resolve, reject) => {
      this.waiting = (text) => {
        // psql's error text comes on its own stream: give it a moment to arrive.
        setTimeout(() => {
          if (this.err !== '') {
            const err = this.err;
            this.err = '';
            reject(new Error(`${this.name}: ${err}`));
          } else resolve(text);
        }, 150);
      };
      this.proc.stdin.write(`${sql}\n\\echo ${END}\n`);
    });
  }

  async begin(): Promise<void> {
    await this.run(`set application_name = 'b82-race-${this.name}';\nbegin;`);
  }

  async close(): Promise<void> {
    if (this.proc.exitCode !== null) return;
    const exited = new Promise((resolve) => this.proc.once('exit', resolve));
    this.proc.stdin.end();
    const timer = setTimeout(() => this.proc.kill(), 5_000);
    await exited;
    clearTimeout(timer);
  }
}

function cleanUp(): void {
  psql(`select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
    where application_name like 'b82-race-%' and pid <> pg_catalog.pg_backend_pid();`);
  psql(`
delete from wallet.wallet_accounts where owner_id = '${M}';
delete from public.profiles where id = '${M}';
delete from auth.users where id = '${M}';`);
}

const setUp = `
insert into auth.users (id, email, raw_app_meta_data)
values ('${M}', 'race-0001@race.demo.usj.test', '{"provider": "keycloak"}');
insert into public.profiles (id, first_name, last_name, badge) values ('${M}', 'Race', 'Member', 'student');
select private.wallet_account('${M}', 'user_available');`;

withoutScheduledJobs();

describe('B82 closing a wallet while the ledger is busy', () => {
  const sessions: Session[] = [];
  const open = (name: string): Session => {
    const s = new Session(name);
    sessions.push(s);
    return s;
  };

  beforeAll(() => {
    cleanUp();
    psql(setUp);
  });
  afterAll(async () => {
    await Promise.all(sessions.map((s) => s.close()));
    cleanUp();
  });

  // 27 Dec: pg_cron's complete-deletions ran at 06:20:00 in the middle of a case here, which then waited on the audit chain.
  it("runs with the database's scheduled jobs paused, so none acts in the middle of a race", () => {
    expect(psql('select count(*) from cron.job where active;').trim()).toBe('0');
  });

  it('refuses at once, and closes once the ledger is free', async () => {
    const posting = open('posting');
    await posting.begin();
    await posting.run(
      `select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));`,
    );
    const deletion = open('deletion');
    await expect(
      deletion.run(
        `begin;\nset local lock_timeout = '3s';\nselect private.wallet_close_member('${M}');`,
      ),
    ).rejects.toThrow(/invalid_state/);
    await posting.run('rollback;');
    await deletion.run(`rollback;\nselect private.wallet_close_member('${M}');`);
    expect(
      psql(
        `select count(*) from wallet.wallet_accounts where owner_id = '${M}' and closed_at is null;`,
      ).trim(),
    ).toBe('0');
  });
});
