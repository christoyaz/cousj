// The console's reference data calls (B45; 06 §10): names, arguments and parsed answers.
import { describe, expect, it } from 'vitest';
import {
  adminListFaculties,
  adminListLegalVersions,
  adminPublishLegal,
  adminUpsertFaculty,
} from './admin-reference.ts';

const faculty = { code: 'FI', name: 'N', kind: 'faculty', campus_id: null, active: true, sort: 0 };
const version = {
  kind: 'licences',
  version: 'licences@v1',
  title: 'T',
  requires_reacceptance: false,
  published_at: '2026-12-23T10:00:00+00:00',
};

function fake(data: unknown) {
  const calls: [string, unknown][] = [];
  const client = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: () => {
        calls.push([name, args]);
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  };
  return { client, calls };
}
const signal = () => new AbortController().signal;

describe('the reference data calls', () => {
  it('lists the faculties and the legal versions', async () => {
    const one = fake([faculty]);
    expect((await adminListFaculties(one.client, signal())).data).toEqual([faculty]);
    expect(one.calls).toEqual([['admin_list_faculties', {}]]);
    const two = fake([version]);
    expect((await adminListLegalVersions(two.client, signal())).data).toEqual([version]);
    expect(two.calls).toEqual([['admin_list_legal_documents', {}]]);
  });

  it('saves a faculty with the keys given and a reason', async () => {
    const { client, calls } = fake(faculty);
    const answer = await adminUpsertFaculty(
      client,
      { faculty: { code: 'FI', campus_id: null, active: false }, reason: 'a reason of ten' },
      signal(),
    );
    expect(answer.data).toEqual(faculty);
    expect(calls).toEqual([
      [
        'admin_upsert_faculty',
        { p_faculty: { code: 'FI', campus_id: null, active: false }, p_reason: 'a reason of ten' },
      ],
    ]);
  });

  it('publishes a text', async () => {
    const { client, calls } = fake(version);
    const answer = await adminPublishLegal(
      client,
      {
        kind: 'licences',
        version: 'licences@v1',
        title: 'T',
        body: 'B',
        reason: 'a reason of ten',
      },
      signal(),
    );
    expect(answer.data).toEqual(version);
    expect(calls).toEqual([
      [
        'admin_publish_legal_document',
        {
          p_kind: 'licences',
          p_version: 'licences@v1',
          p_title: 'T',
          p_body_md: 'B',
          p_reason: 'a reason of ten',
        },
      ],
    ]);
  });

  it('gives no data for an answer of the wrong shape', async () => {
    const { client } = fake([{ ...faculty, sort: -1 }]);
    const answer = await adminListFaculties(client, signal());
    expect(answer.data).toBeNull();
    expect(answer.error).not.toBeNull();
  });
});
