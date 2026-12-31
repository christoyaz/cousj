// The two parts of /campuses/:id (design 06 §9.7): the campus's fields and its gates. Both stay mounted, so the form
// keeps what was typed while the other shows; the gates are read on the first visit. Arrow keys move between tabs.
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';

const TABS = ['details', 'gates'] as const;
type Tab = (typeof TABS)[number];

export function CampusTabs({ details, gates }: { details: ReactNode; gates: ReactNode }) {
  const { t } = useTranslation();
  const ids = useId();
  const [shown, setShown] = useState<Tab>('details');
  const [visited, setVisited] = useState(false);
  const show = (tab: Tab) => {
    setShown(tab);
    if (tab === 'gates') setVisited(true);
  };
  const move = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const next = shown === 'details' ? 'gates' : 'details';
    show(next);
    document.getElementById(`${ids}-tab-${next}`)?.focus();
  };
  const label = {
    details: t('console.campuses.detailsTab'),
    gates: t('console.campuses.gates.tab'),
  };
  return (
    <div className="grid gap-4">
      <div
        role="tablist"
        aria-label={t('console.campuses.sections')}
        className="flex gap-2 border-b border-border"
      >
        {TABS.map((tab) => (
          <Button
            key={tab}
            id={`${ids}-tab-${tab}`}
            role="tab"
            variant="ghost"
            aria-selected={shown === tab}
            aria-controls={`${ids}-panel-${tab}`}
            tabIndex={shown === tab ? 0 : -1}
            className="rounded-none aria-selected:border-b-2 aria-selected:border-primary"
            onClick={() => show(tab)}
            onKeyDown={move}
          >
            {label[tab]}
          </Button>
        ))}
      </div>
      {TABS.map((tab) => (
        <div
          key={tab}
          id={`${ids}-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`${ids}-tab-${tab}`}
          hidden={shown !== tab}
        >
          {tab === 'details' ? details : visited ? gates : null}
        </div>
      ))}
    </div>
  );
}
