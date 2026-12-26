// C14 Stats (design 06 §9.14, B95): the operational numbers for a period, in tables, for every campus or one. The
// numbers come from admin_stats(), which hides the small ones itself: this page only spells out "<5" and "hidden".
// The campus and the period live in this component's state, never in the address (R-5). The Impact USJ block (X3) is
// USJ's published totals of this semester, which neither one changes. The router's guard decides who may open the page, and the server decides again.
import { adminStats, type AdminStats, type StatsCell, type StatsImpact } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { useStaff } from '../../auth/useStaff';
import { unwrap } from '../../api/read-failure';
import { CampusFilter, type CampusOption } from '../../components/CampusFilter';
import { ErrorMessage } from '../../components/ErrorMessage';
import { formatDay } from '../users/dates';
import { co2Amount, groupedCount, kmAmount, usdAmount } from './impact-format';

const PRESETS = ['week', 'month', 'year', 'custom'] as const;
type Preset = (typeof PRESETS)[number];

interface Period {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const BEIRUT_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' });
const FIELD =
  'min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring';

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(day) - days * DAY_MS).toISOString().slice(0, 10);

/** The Beirut day, read again when the tab comes back, so that a page left open overnight moves on. */
function useToday(): [string, () => void] {
  const [today, setToday] = useState(() => BEIRUT_DAY.format(new Date()));
  const [refresh] = useState(() => () => {
    setToday(BEIRUT_DAY.format(new Date()));
  });
  useEffect(() => {
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refresh]);
  return [today, refresh];
}

/** The days of a preset that ends on `today` (a Beirut calendar day); the academic year starts on 1 September. */
export function periodOf(preset: Exclude<Preset, 'custom'>, today: string): Period {
  if (preset === 'week') return { from: daysBefore(today, 6), to: today };
  if (preset === 'month') return { from: daysBefore(today, 29), to: today };
  const year = Number(today.slice(0, 4)) - (today.slice(5) < '09-01' ? 1 : 0);
  return { from: `${String(year)}-09-01`, to: today };
}

/** What admin_stats takes: two days in order, 366 at most. */
function accepted({ from, to }: Period): boolean {
  const days = daysBetween(from, to);
  return days >= 0 && days <= 365;
}

/** The page behind features.admin_stats: nothing is asked for while it is off (the server refuses too). */
export function StatsPage() {
  const { t } = useTranslation();
  const staff = useStaff();
  if (staff !== undefined && staff !== null && staff.flags['admin_stats'] !== true) {
    return (
      <div className="grid gap-6">
        <h1 className="text-2xl font-semibold">{t('console.stats.title')}</h1>
        <p>{t('console.stats.off')}</p>
      </div>
    );
  }
  if (staff === undefined) return <p role="status">{t('console.stats.loading')}</p>;
  // A whoami that cannot be read is not "off": the page asks, and the server answers.
  return <Stats />;
}

function Stats() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const periodId = useId();
  const errorId = useId();
  const [today, refreshToday] = useToday();
  const [preset, setPreset] = useState<Preset>('week');
  const [custom, setCustom] = useState<Period>(() => periodOf('week', today));
  // The campus picked, with its name: a closed one drops out of the rows of a period with no trip of its own.
  const [picked, setPicked] = useState<CampusOption | null>(null);
  const campusId = picked?.id ?? null;
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));

  const period = preset === 'custom' ? custom : periodOf(preset, today);
  const valid = accepted(period);
  const read = (campus: string | null, enabled: boolean) => ({
    queryKey: ['stats', period.from, period.to, campus],
    enabled,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      unwrap(await adminStats(client, { ...period, campusId: campus }, signal)),
  });
  // The all-campuses read always runs: its rows are the campuses the filter offers (a filtered answer has one).
  const all = useQuery(read(null, valid));
  const one = useQuery(read(campusId, valid && campusId !== null));
  const query = campusId === null ? all : one;
  // Kept across periods, so the filter never loses the campus picked while the next period loads.
  const [rows, setRows] = useState<AdminStats['by_campus']>([]);
  if (all.data !== undefined && all.data.by_campus !== rows) setRows(all.data.by_campus);
  const listed = rows.map((row, index) => ({
    id: row.campus_id,
    shortName: row.short_name,
    active: row.active,
    sort: index,
  }));
  const options =
    picked === null || listed.some((option) => option.id === picked.id)
      ? listed
      : [...listed, { ...picked, sort: listed.length }];

  // Shown beside the numbers too: a later read that fails must not leave old ones looking current.
  let failure = null;
  if (query.isError) {
    const code =
      'code' in query.error && typeof query.error.code === 'string' ? query.error.code : 'unknown';
    failure = <ErrorMessage code={code} reference={reference} />;
  }

  let body;
  if (!valid) {
    body = (
      <p role="alert" id={errorId} className="text-destructive">
        {t('console.stats.period.invalid')}
      </p>
    );
  } else if (query.data !== undefined) {
    body = (
      <>
        {failure}
        <Numbers stats={query.data} />
      </>
    );
  } else {
    body = failure ?? undefined;
  }

  const date = (end: keyof Period) => (
    <label className="flex items-center gap-2 text-sm font-medium">
      {t(`console.stats.period.${end}`)}
      <input
        type="date"
        className={FIELD}
        aria-invalid={!valid}
        aria-describedby={valid ? undefined : errorId}
        value={custom[end]}
        onChange={(event) => {
          setCustom({ ...custom, [end]: event.target.value });
        }}
      />
    </label>
  );

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{t('console.stats.title')}</h1>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <label htmlFor={periodId} className="text-sm font-medium">
            {t('console.stats.period.label')}
          </label>
          <select
            id={periodId}
            className={FIELD}
            value={preset}
            onChange={(event) => {
              refreshToday();
              setPreset(event.target.value as Preset);
            }}
          >
            {PRESETS.map((name) => (
              <option key={name} value={name}>
                {t(`console.stats.period.${name}`)}
              </option>
            ))}
          </select>
        </div>
        {preset === 'custom' ? (
          <>
            {date('from')}
            {date('to')}
          </>
        ) : null}
        <CampusFilter
          campuses={options}
          value={campusId}
          onChange={(id) => {
            setPicked(options.find((option) => option.id === id) ?? null);
          }}
        />
      </div>
      {/* Always there, so that a screen reader hears the text arrive. */}
      <p role="status">{valid && body === undefined ? t('console.stats.loading') : null}</p>
      {body}
    </div>
  );
}

function useSpelled() {
  const { t } = useTranslation();
  return (value: StatsCell | null): string => {
    if (value === null) return t('console.stats.notShown');
    if (value === '<5') return t('console.stats.small');
    if (value === 'hidden') return t('console.stats.hidden');
    return String(value);
  };
}

function Figures({ name, rows }: { name: string; rows: [string, ReactNode][] }) {
  return (
    <table className="w-full max-w-xl border-collapse text-start">
      <caption className="p-2 text-start text-lg font-semibold">{name}</caption>
      <tbody>
        {rows.map(([label, figure]) => (
          <tr key={label} className="border-b border-border">
            <th scope="row" className="p-2 text-start font-normal">
              {label}
            </th>
            <td className="p-2 text-end">{figure}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const CO2 = {
  kg: tk('console.stats.impact.kg'),
  t: tk('console.stats.impact.tonnes'),
} as const;

const CAMPUS_COLUMNS = [
  'active_members',
  'active_drivers',
  'published',
  'completed',
  'cancelled_by_driver',
  'cancelled_late',
  'seats_offered',
  'seats_booked',
  'requests_created',
  'reports_opened',
] as const;

/** USJ's published Impact totals of this semester: every campus, whatever is picked above. */
function Impact({ impact: { since, through, totals } }: { impact: StatsImpact }) {
  const { t } = useTranslation();
  const headingId = useId();
  const unavailable = t('console.stats.impact.unavailable');
  const co2 = totals === null ? null : co2Amount(totals.co2_g);
  const rows: [string, string][] = [
    [t('console.stats.impact.rides'), totals === null ? unavailable : groupedCount(totals.rides)],
    [
      t('console.stats.impact.distance'),
      totals === null
        ? unavailable
        : t('console.stats.impact.km', { value: kmAmount(totals.on_board_m) }),
    ],
    [
      t('console.stats.impact.co2'),
      co2 === null ? unavailable : t(CO2[co2.unit], { value: co2.value }),
    ],
    [
      t('console.stats.impact.money'),
      totals === null || totals.money_minor === null
        ? unavailable
        : t('console.stats.impact.usd', { value: usdAmount(totals.money_minor) }),
    ],
  ];
  return (
    <section aria-labelledby={headingId} className="grid max-w-xl gap-2">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('console.stats.impact.title', { since: formatDay(since) })}
      </h2>
      {through === null ? null : (
        <p>{t('console.stats.impact.through', { day: formatDay(through) })}</p>
      )}
      <table className="w-full border-collapse text-start">
        <tbody>
          {rows.map(([label, figure]) => (
            <tr key={label} className="border-b border-border">
              <th scope="row" className="p-2 text-start font-normal">
                {label}
              </th>
              <td className="p-2 text-end">{figure}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm">{t('console.stats.impact.filters')}</p>
      <details className="text-sm">
        <summary>{t('console.stats.impact.how')}</summary>
        <p>{t('console.stats.impact.how.steps')}</p>
        <p>{t('console.stats.impact.how.fuel')}</p>
        <p>{t('console.stats.impact.how.co2')}</p>
        <p>{t('console.stats.impact.how.money')}</p>
      </details>
    </section>
  );
}

function Numbers({ stats }: { stats: AdminStats }) {
  const { t } = useTranslation();
  const spelled = useSpelled();
  const { members, trips, seats, requests, reliability, reports, sanctions } = stats;
  const figures = <K extends string>(block: string, values: Record<K, StatsCell | null>) =>
    (Object.keys(values) as K[]).map((key): [string, string] => [
      t(`console.stats.${block}.${key}`),
      spelled(values[key]),
    ]);
  const { by_role: byRole, ...counts } = members;

  return (
    <>
      {stats.impact === null ? null : <Impact impact={stats.impact} />}
      <p>{t('console.stats.shown', { from: formatDay(stats.from), to: formatDay(stats.to) })}</p>
      <Figures name={t('console.stats.members.title')} rows={figures('members', counts)} />
      {byRole === null ? (
        <p>{t('console.stats.roles.leftOut')}</p>
      ) : (
        <Figures name={t('console.stats.roles.title')} rows={figures('roles', byRole)} />
      )}
      <Figures name={t('console.stats.trips.title')} rows={figures('trips', trips)} />
      <Figures
        name={t('console.stats.seats.title')}
        rows={[
          ...figures('seats', { offered: seats.offered, booked: seats.booked }),
          [
            t('console.stats.seats.fill_rate'),
            seats.fill_rate === null
              ? seats.offered === 0
                ? t('console.stats.none')
                : spelled(null)
              : t('console.stats.percent', { value: seats.fill_rate }),
          ],
        ]}
      />
      <Figures name={t('console.stats.requests.title')} rows={figures('requests', requests)} />
      <Figures
        name={t('console.stats.reliability.title')}
        rows={figures('reliability', reliability)}
      />
      <Figures
        name={t('console.stats.reports.title')}
        rows={[
          ...figures('reports', { opened: reports.opened, closed: reports.closed }),
          [
            t('console.stats.reports.median'),
            reports.median_first_action_h === null
              ? // For every campus the server gives no median only when no report has had a first action.
                (stats.campus_id === null && reports.opened !== 'hidden') || reports.opened === 0
                ? t('console.stats.none')
                : spelled(null)
              : t('console.stats.hours', { value: reports.median_first_action_h }),
          ],
        ]}
      />
      <Figures name={t('console.stats.sanctions.title')} rows={figures('sanctions', sanctions)} />
      <div
        className="overflow-x-auto"
        role="region"
        aria-label={t('console.stats.byCampus.title')}
        tabIndex={0}
      >
        <table className="w-full border-collapse text-start">
          <caption className="p-2 text-start text-lg font-semibold">
            {t('console.stats.byCampus.title')}
          </caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="p-2 text-start">
                {t('console.campus.label')}
              </th>
              {CAMPUS_COLUMNS.map((column) => (
                <th key={column} scope="col" className="p-2 text-end">
                  {t(`console.stats.byCampus.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.by_campus.map((row) => (
              <tr key={row.campus_id} className="border-b border-border">
                <th scope="row" className="p-2 text-start font-normal">
                  {row.active
                    ? row.short_name
                    : t('console.campus.closed', { name: row.short_name })}
                </th>
                {CAMPUS_COLUMNS.map((column) => (
                  <td key={column} className="p-2 text-end">
                    {spelled(row[column])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
