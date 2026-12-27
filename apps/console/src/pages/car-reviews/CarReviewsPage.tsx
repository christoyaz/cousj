// Car review (design 06 §9.13): the cars saved as a category default, waiting for a moderator, who approves,
// lowers the category or rejects, with a reason. No plate: the decision does not need it. The server checks every
// rule again, and refuses a car changed since the list was read.
import { adminDecideVehicleReview, adminListVehicleReviews } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { VehicleReview } from '@cousj/schemas';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { UserChip } from '../../components/UserChip';

const CALL_LIMIT_MS = 15_000;
const QUEUE = ['car-reviews'] as const;

const CATEGORY: Record<string, string> = {
  small_city: tk('vehicles.category.small_city'),
  compact: tk('vehicles.category.compact'),
  family_sedan: tk('vehicles.category.family_sedan'),
  compact_suv: tk('vehicles.category.compact_suv'),
  pickup: tk('vehicles.category.pickup'),
  large_suv: tk('vehicles.category.large_suv'),
  hybrid: tk('vehicles.category.hybrid'),
  electric: tk('vehicles.category.electric'),
};
// The categories a car can be lowered to; the server accepts only one that burns less than the car's.
const LOWER = ['small_city', 'compact', 'family_sedan', 'compact_suv', 'pickup', 'large_suv'];

export function CarReviewsPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queries = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const [car, setCar] = useState<VehicleReview | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const category = (value: string) => {
    const key = CATEGORY[value];
    return key === undefined ? value : t(key);
  };

  const decide = useMutation({
    mutationFn: async ({ on, result }: { on: VehicleReview; result: ReasonResult }) => {
      const [decision, lower] = (result.category ?? '').split(':');
      return unwrap(
        await adminDecideVehicleReview(
          client,
          {
            vehicleId: on.vehicle_id,
            vehicleModelId: on.vehicle_model_id,
            modelYear: on.year,
            decision: decision as 'approve' | 'downgrade' | 'reject',
            ...(lower === undefined ? {} : { category: lower }),
            reason: result.reason,
          },
          AbortSignal.timeout(CALL_LIMIT_MS),
        ),
      );
    },
    onSuccess: async () => {
      setCar(null);
      await queries.invalidateQueries({ queryKey: QUEUE });
    },
    onError: async (error) => {
      const code = error instanceof ReadFailure ? error.code : 'unknown';
      // Decided or changed by someone else: what is on screen is old.
      if (code === 'version_conflict' || code === 'invalid_state' || code === 'not_found') {
        setCar(null);
        setChanged(true);
      } else {
        setRefusal(code);
      }
      // Also after no answer at all: the decision may have landed.
      await queries.invalidateQueries({ queryKey: QUEUE });
    },
  });

  const columns: DataTableColumn<VehicleReview>[] = [
    {
      id: 'added',
      header: t('console.carReviews.column.added'),
      cell: (row) => <DateTime at={row.created_at} now={now} />,
    },
    {
      id: 'owner',
      header: t('console.carReviews.column.owner'),
      cell: (row) => (
        <UserChip member={{ id: row.owner.user_id, displayName: row.owner.display_name }} />
      ),
    },
    {
      id: 'car',
      header: t('console.carReviews.column.car'),
      cell: (row) => [row.make, row.model, row.variant].filter(Boolean).join(' '),
    },
    {
      id: 'category',
      header: t('console.carReviews.column.category'),
      cell: (row) => category(row.category),
    },
    { id: 'year', header: t('console.carReviews.column.year'), cell: (row) => String(row.year) },
    {
      id: 'decide',
      header: t('console.carReviews.column.decide'),
      cell: (row) => (
        <Button
          variant="outline"
          aria-label={t('console.carReviews.decideFor', { name: row.owner.display_name })}
          onClick={() => {
            setRefusal(null);
            setChanged(false);
            setCar(row);
          }}
        >
          {t('console.carReviews.decide')}
        </Button>
      ),
    },
  ];

  const options =
    car === null
      ? []
      : [
          { value: 'approve', label: t('console.carReviews.option.approve') },
          // An electric car has no litres to lower.
          ...(car.l_per_100km === null
            ? []
            : LOWER.filter((value) => value !== car.category).map((value) => ({
                value: `downgrade:${value}`,
                label: t('console.carReviews.option.downgrade', { category: category(value) }),
              }))),
          { value: 'reject', label: t('console.carReviews.option.reject') },
        ];

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.carReviews.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('console.carReviews.intro')}</p>
      {changed ? (
        <p role="alert" className="text-sm font-medium">
          {t('console.carReviews.changed')}
        </p>
      ) : null}
      <DataTable
        refetchInterval={60_000}
        caption={t('console.carReviews.caption')}
        queryKey={QUEUE}
        columns={columns}
        rowKey={(row) => row.vehicle_id}
        emptyText={t('console.carReviews.empty')}
        fetchPage={async ({ signal }) => {
          const rows = unwrap(await adminListVehicleReviews(client, signal));
          setNow(new Date());
          return { rows, nextCursor: null };
        }}
      />
      <ReasonDialog
        key={car?.vehicle_id ?? 'none'}
        open={car !== null}
        onOpenChange={(open) => {
          if (!open) setCar(null);
        }}
        title={t('console.carReviews.dialogTitle')}
        confirmLabel={t('console.carReviews.confirm')}
        category={{ legend: t('console.carReviews.decision'), options }}
        consequence={
          <>
            <p>{t('console.carReviews.consequence')}</p>
            {refusal === null ? null : refusal === 'invalid_input' ? (
              <p role="alert">{t('console.carReviews.notLower')}</p>
            ) : (
              <DialogRefusal code={refusal} reference={reference} />
            )}
          </>
        }
        pending={decide.isPending}
        onConfirm={(result) => {
          if (car !== null) {
            setRefusal(null);
            decide.mutate({ on: car, result });
          }
        }}
      />
    </div>
  );
}
