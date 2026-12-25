// eta-live's answer (B38b; 04 §5.6): the free-flow drive of each leg still ahead, what each one ends at, the hour's
// traffic factor and the pickup dwell. It holds no coordinate. A shape it does not know is null, never half read.
import { z } from 'zod';

const kind = z.enum(['pickup', 'dropoff', 'campus', 'destination']);

const etaLegs = z
  .object({
    legs_s: z.array(z.number().min(0)).max(16),
    seqs: z.array(z.int().min(0).nullable()).max(16),
    kinds: z.array(kind).max(16),
    tod_factor: z.number().gt(0).max(10),
    dwell_s: z.int().min(0),
  })
  .refine((a) => a.legs_s.length === a.seqs.length && a.seqs.length === a.kinds.length);

export interface EtaLeg {
  /** The stop the leg ends at; null is the campus. */
  seq: number | null;
  kind: z.infer<typeof kind>;
  durationS: number;
}

export interface EtaLegs {
  legs: EtaLeg[];
  todFactor: number;
  dwellS: number;
}

export function parseEtaLegs(answer: unknown): EtaLegs | null {
  const parsed = etaLegs.safeParse(answer);
  if (!parsed.success) return null;
  const a = parsed.data;
  return {
    legs: a.legs_s.map((durationS, i) => ({
      seq: a.seqs[i] ?? null,
      kind: a.kinds[i] as EtaLeg['kind'],
      durationS,
    })),
    todFactor: a.tod_factor,
    dwellS: a.dwell_s,
  };
}
