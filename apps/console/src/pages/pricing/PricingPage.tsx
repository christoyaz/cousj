// C12 (design 06 §9.12, x3-pricing-impact §2.2): the Fuel, Electricity, Exchange rate and Cost-share rules tabs. A
// tab is read on its first visit and stays mounted, so what was typed is kept. Arrow keys move between tabs.
import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { ElectricityTab, FxTab } from './RateTabs';
import { FuelPage } from './FuelPage';
import { RulesTab } from './RulesTab';

const TABS = ['fuel', 'electricity', 'fx', 'rules'] as const;
type Tab = (typeof TABS)[number];
const PANELS = { fuel: FuelPage, electricity: ElectricityTab, fx: FxTab, rules: RulesTab };

export function PricingPage() {
  const { t } = useTranslation();
  const ids = useId();
  const [shown, setShown] = useState<Tab>('fuel');
  const [visited, setVisited] = useState<readonly Tab[]>(['fuel']);
  const show = (tab: Tab) => {
    setShown(tab);
    setVisited((seen) => (seen.includes(tab) ? seen : [...seen, tab]));
  };
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    const next = TABS[(TABS.indexOf(shown) + step + TABS.length) % TABS.length] ?? 'fuel';
    show(next);
    document.getElementById(`${ids}-tab-${next}`)?.focus();
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <div
        role="tablist"
        aria-label={t('console.pricing.sections')}
        className="flex flex-wrap gap-2 border-b border-border"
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
            {t(`console.pricing.tab.${tab}`)}
          </Button>
        ))}
      </div>
      {TABS.map((tab) => {
        const Panel = PANELS[tab];
        return (
          <div
            key={tab}
            id={`${ids}-panel-${tab}`}
            role="tabpanel"
            aria-labelledby={`${ids}-tab-${tab}`}
            hidden={shown !== tab}
          >
            {visited.includes(tab) ? <Panel /> : null}
          </div>
        );
      })}
    </div>
  );
}
