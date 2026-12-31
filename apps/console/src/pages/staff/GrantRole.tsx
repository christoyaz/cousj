// Grant a role (design 06 §9.6): find a member with the §9.5 search, choose moderator or admin, then the page's
// reason dialog asks for the reason and the typed word. Nothing is written here; the page makes the call.
import type { StaffRole } from '@cousj/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { MemberSearch } from '../sanctions/MemberSearch';
import { roleLabel } from './labels';
import type { RoleChange } from './roleChange';
import { CARD, SELECT } from '../look';

const ROLES: readonly StaffRole[] = ['moderator', 'admin'];

export function GrantRole({ onGrant }: { onGrant: (change: RoleChange) => void }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<{ userId: string; name: string } | null>(null);
  const [role, setRole] = useState<StaffRole>('moderator');
  return (
    <section aria-label={t('console.staff.grant.title')} className="grid gap-3">
      <h2 className="text-lg font-semibold">{t('console.staff.grant.title')}</h2>
      <MemberSearch onChoose={(userId, name) => setChosen({ userId, name })} />
      {chosen === null ? null : (
        <div className={`flex flex-wrap items-end gap-3 ${CARD}`}>
          <p className="font-medium">{t('console.staff.grant.selected', { name: chosen.name })}</p>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.staff.grant.role')}
            <select
              className={SELECT}
              value={role}
              onChange={(event) => setRole(event.target.value === 'admin' ? 'admin' : 'moderator')}
            >
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {roleLabel(t, value)}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={() => onGrant({ kind: 'grant', ...chosen, role })}>
            {t('console.staff.grant.button')}
          </Button>
        </div>
      )}
    </section>
  );
}
