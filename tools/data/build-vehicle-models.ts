// Builds supabase/seed/vehicle_models.csv, the car model seed of extra X1 (design 04 §7.6, review-log X1-14),
// from the extracts committed in tools/data/sources. No figure is typed by hand, and nothing is loaded into a
// database here.
//
//   node tools/data/build-vehicle-models.ts                       # rebuild the seed
//   node tools/data/build-vehicle-models.ts --extract <ademe.csv> # first remake the ADEME extract
//
// `alias_of` holds the twin row's slug: the ids are the database's to give.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADEME_MODELS, ALIASES, EPA_MODELS } from './vehicle-models-list.ts';

const COLUMNS = [
  'slug',
  'make',
  'model',
  'variant',
  'model_year_from',
  'model_year_to',
  'alias_of',
  'powertrain',
  'fuel_grade',
  'category',
  'is_category_default',
  'consumption_source',
  'source_ref',
  'source_cycle',
  'source_value',
  'real_world_factor',
  'l_per_100km',
  'kwh_per_100km',
  'co2_g_per_km',
  'dataset_version',
  'licence_note',
  'active',
] as const;

type Powertrain = 'ice' | 'hev' | 'phev' | 'bev';
export type SeedRow = Record<(typeof COLUMNS)[number], string | number | boolean>;

const ADEME_COLUMNS = [
  'Marque',
  'Modèle',
  'Energie',
  'Carrosserie',
  'Gamme',
  'Cylindrée',
  'Type de boite',
  'Puissance nominale électrique',
  'Conso vitesse mixte Max',
  'Conso elec Max',
];
// Diesel (private diesel cars are banned), LPG and ethanol are left out.
const ADEME_ENERGY: Record<string, Powertrain> = {
  ESSENCE: 'ice',
  'ESS+ELEC HNR': 'hev',
  'ELEC+ESSENC HR': 'phev',
  ELECTRIC: 'bev',
};
const GEARBOX: Record<string, string> = {
  AUTOMATIQUE: 'AT',
  MECANIQUE: 'MT',
  'VARIATION CONTINUE': 'CVT',
};
const FIRST_YEAR = 2005;
const HYBRID_NAME: Partial<Record<Powertrain, string>> = { hev: 'hybrid', phev: 'plug-in hybrid' };

export function parseCsv(text: string, delimiter: string): Record<string, string>[] {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < body.length; i += 1) {
    const c = body.charAt(i);
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body.charAt(i + 1) === '"') {
        cell += c;
        i += 1;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === delimiter || c === '\n') {
      line.push(cell);
      cell = '';
      if (c === '\n') {
        lines.push(line);
        line = [];
      }
    } else cell += c;
  }
  if (cell !== '' || line.length > 0) lines.push([...line, cell]);
  const [head = [], ...rest] = lines;
  return rest.map((cells) => Object.fromEntries(head.map((name, i) => [name, cells[i] ?? ''])));
}

const cell = (row: Record<string, string>, column: string) => row[column] ?? '';

function toCsv(rows: unknown[][], delimiter: string): string {
  const quote = (v: unknown) => {
    const s = String(v);
    return s.includes(delimiter) || /["\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return rows.map((r) => `${r.map(quote).join(delimiter)}\n`).join('');
}

/** The raw ADEME file cut to the listed models, petrol and electricity, and the columns read; repeats dropped. */
export function ademeExtract(raw: string): string {
  const seen = new Set<string>();
  const kept: unknown[][] = [['source_row', ...ADEME_COLUMNS]];
  parseCsv(raw, ';').forEach((r, i) => {
    if (!ADEME_MODELS[cell(r, 'Marque')]?.models[cell(r, 'Modèle')]) return;
    if (!ADEME_ENERGY[cell(r, 'Energie')]) return;
    const cells = ADEME_COLUMNS.map((c) => cell(r, c));
    const key = cells.join('\u0000');
    if (seen.has(key)) return;
    seen.add(key);
    kept.push([i + 2, ...cells]); // the line of the raw file, its header being line 1
  });
  return toCsv(kept, ';');
}

const slugify = (...parts: unknown[]) =>
  parts
    .join(' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-|-$/g, '');

const decimal = (value: string) => Number(value.replace(',', '.'));

interface Figure {
  make: string;
  model: string;
  variant: string;
  powertrain: Powertrain;
  category: string;
  year: number;
  source: 'epa' | 'ademe';
  ref: string;
  published: number;
  factor: number;
  /** Real-world: L/100 km, or kWh/100 km for an electric car. */
  used: number;
  date: string;
}

function seedRow(f: Figure): SeedRow {
  const electric = f.powertrain === 'bev';
  const used = f.used.toFixed(4);
  return {
    slug: slugify(f.source, f.make, f.model, f.powertrain, f.variant, f.year),
    make: f.make,
    model: f.model,
    // The picker shows no powertrain, so a hybrid says so: several share their engine and gearbox with a petrol car.
    variant: `${f.variant} ${HYBRID_NAME[f.powertrain] ?? ''}`.trim(),
    model_year_from: f.year,
    model_year_to: f.year,
    alias_of: '',
    powertrain: f.powertrain,
    // Neither source says which octane a car needs here: 95, the cheaper one.
    fuel_grade: electric ? '' : 'ron95',
    category: electric ? 'electric' : f.category,
    is_category_default: false,
    consumption_source: f.source,
    source_ref: f.ref,
    source_cycle: f.source === 'epa' ? 'epa_label' : 'wltp',
    source_value: f.published.toFixed(4),
    real_world_factor: f.factor.toFixed(3),
    l_per_100km: electric ? '' : used,
    kwh_per_100km: electric ? used : '',
    co2_g_per_km: electric ? '' : Math.round(Number(used) * 23.48),
    dataset_version: `${f.source}-${f.date}`,
    licence_note:
      f.source === 'ademe'
        ? `ADEME Car Labelling, Licence Ouverte 2.0, data of ${f.date}.`
        : `US EPA fueleconomy.gov vehicle data, public domain, data of ${f.date}.`,
    active: true,
  };
}

/** The thirstiest figure of each key: an honest ceiling, not a generous one. */
function thirstiest<T>(items: T[], key: (item: T) => string, figure: (item: T) => number): T[] {
  const best = new Map<string, T>();
  for (const item of items) {
    const held = best.get(key(item));
    if (held === undefined || figure(item) > figure(held)) best.set(key(item), item);
  }
  return [...best.values()];
}

function ademeCategory(body: string, gamme: string): string {
  if (body === 'TS TERRAINS/CHEMINS')
    return ['SUPERIEURE', 'LUXE'].includes(gamme) ? 'large_suv' : 'compact_suv';
  if (body === 'MINIBUS') return 'large_suv';
  if (body === 'MINISPACE') return 'small_city';
  if (body === 'COMBISPACE' || body.startsWith('MONOSPACE')) return 'compact_suv';
  if (gamme === 'ECONOMIQUE') return 'small_city';
  return gamme.endsWith('INFERIEURE') ? 'compact' : 'family_sedan';
}

/** `date` is the day of ADEME's data. The file has no model year: a row covers that year and no other. */
export function ademeRows(extract: string, date: string) {
  const skipped = { plugIn: 0, noFigure: 0 };
  const year = Number(date.slice(0, 4));
  const figures: Figure[] = [];
  for (const r of year < FIRST_YEAR ? [] : parseCsv(extract, ';')) {
    const names = ADEME_MODELS[cell(r, 'Marque')];
    const model = names?.models[cell(r, 'Modèle')];
    const powertrain = ADEME_ENERGY[cell(r, 'Energie')];
    if (!names || !model || !powertrain) continue;
    // A cabriolet is another body than the car of the same name, so its figure is not that car's.
    if (cell(r, 'Carrosserie') === 'CABRIOLET') continue;
    // ADEME's litres for a plug-in hybrid are the weighted figure with a full battery; 04 §7.1 prices it in
    // charge-sustaining mode, which the file does not give.
    if (powertrain === 'phev') {
      skipped.plugIn += 1;
      continue;
    }
    const electric = powertrain === 'bev';
    const published = decimal(cell(r, electric ? 'Conso elec Max' : 'Conso vitesse mixte Max'));
    if (!(published > 0)) {
      skipped.noFigure += 1;
      continue;
    }
    const power = decimal(cell(r, 'Puissance nominale électrique'));
    const litres = (Number(r['Cylindrée']) / 1000).toFixed(1);
    figures.push({
      make: names.make,
      model,
      variant: electric
        ? power > 0
          ? `${String(Math.round(power))} kW`
          : ''
        : `${litres} ${GEARBOX[cell(r, 'Type de boite')] ?? ''}`.trim(),
      powertrain,
      category: ademeCategory(cell(r, 'Carrosserie'), cell(r, 'Gamme')),
      year,
      source: 'ademe',
      ref: `ademe-car-labelling:row-${cell(r, 'source_row')}`,
      published,
      factor: 1.2,
      used: (electric ? published / 10 : published) * 1.2, // electricity is published in Wh/km
      date,
    });
  }
  const best = thirstiest(
    figures,
    (f) => slugify(f.make, f.model, f.powertrain, f.variant),
    (f) => f.used,
  );
  return { rows: best.map(seedRow), skipped };
}

function epaCategory(vclass: string): string {
  if (/pickup/i.test(vclass)) return 'pickup';
  if (/standard sport utility|van|special purpose/i.test(vclass)) return 'large_suv';
  if (/sport utility/i.test(vclass)) return 'compact_suv';
  if (/subcompact|minicompact|two seaters/i.test(vclass)) return 'small_city';
  if (/compact|small station/i.test(vclass)) return 'compact';
  return 'family_sedan';
}

const listed = (make: string, model: string) =>
  (EPA_MODELS[make] ?? []).some((start) => model === start || model.startsWith(`${start} `));

/** EPA's vehicles.csv: MPG and kWh/100 mi, taken as published (factor 1.00). */
export function epaRows(text: string, date: string): SeedRow[] {
  const figures: Figure[] = [];
  for (const r of parseCsv(text, ',')) {
    const make = cell(r, 'make');
    const model = cell(r, 'model');
    const year = Number(r['year']);
    const fuel = cell(r, 'fuelType1');
    const electric = fuel === 'Electricity';
    if (year < FIRST_YEAR || !listed(make, model) || !(electric || fuel.endsWith('Gasoline')))
      continue;
    const published = Number(r[electric ? 'combE' : 'comb08']);
    if (!(published > 0)) continue;
    const kind = cell(r, 'atvType');
    const powertrain: Powertrain = electric
      ? 'bev'
      : kind === 'Plug-in Hybrid'
        ? 'phev' // comb08 is its figure in charge-sustaining mode
        : kind === 'Hybrid'
          ? 'hev'
          : 'ice';
    const trany = cell(r, 'trany');
    const gearbox = trany.startsWith('Manual') ? 'MT' : trany.includes('variable') ? 'CVT' : 'AT';
    figures.push({
      make,
      model,
      variant: electric ? '' : `${cell(r, 'displ')} L ${cell(r, 'cylinders')} cyl ${gearbox}`,
      powertrain,
      category: epaCategory(cell(r, 'VClass')),
      year,
      source: 'epa',
      ref: `epa:${cell(r, 'id')}`,
      published,
      factor: 1,
      used: electric ? published / 1.609344 : 235.2146 / published,
      date,
    });
  }
  const best = thirstiest(
    figures,
    (f) => slugify(f.make, f.model, f.powertrain, f.variant, f.year),
    (f) => f.used,
  ).map(seedRow);
  // Years in a row with one figure become one row.
  const group = (r: SeedRow) => slugify(r.make, r.model, r.powertrain, r.variant);
  best.sort(
    (a, b) =>
      group(a).localeCompare(group(b), 'en') ||
      Number(a.model_year_from) - Number(b.model_year_from),
  );
  const joined: SeedRow[] = [];
  for (const row of best) {
    const last = joined.at(-1);
    if (
      last &&
      group(last) === group(row) &&
      Number(last.model_year_to) + 1 === row.model_year_from &&
      last.l_per_100km === row.l_per_100km &&
      last.kwh_per_100km === row.kwh_per_100km
    ) {
      last.model_year_to = row.model_year_to;
    } else joined.push(row);
  }
  return joined;
}

export function aliasRows(rows: SeedRow[]): SeedRow[] {
  const aliases = ALIASES.flatMap(({ make, model, twin, from = FIRST_YEAR, to = 2030 }) => {
    const names = new RegExp(`^${twin.model}( (2WD|4WD|AWD|FWD|RWD))*$`);
    return rows.flatMap((row) => {
      const first = Math.max(from, Number(row.model_year_from));
      const last = Math.min(to, Number(row.model_year_to));
      const fits =
        row.make === twin.make &&
        names.test(String(row.model)) &&
        (twin.litres === undefined || String(row.variant).startsWith(`${twin.litres} `)) &&
        first <= last;
      if (!fits) return [];
      // One row a year, so that two drivetrains of a twin are weighed year by year.
      return Array.from({ length: last - first + 1 }, (_, i) => ({
        ...row,
        make,
        model,
        model_year_from: first + i,
        model_year_to: first + i,
        alias_of: row.slug,
      }));
    });
  });
  // Two drivetrains of one twin make one alias: the thirstier.
  const yearly = thirstiest(
    aliases,
    (r) => [r.make, r.model, r.powertrain, r.variant, r.model_year_from].join('|'),
    (r) => Number(r.l_per_100km || r.kwh_per_100km),
  );
  // Years that follow each other and point at the same twin row are one alias.
  const joined: SeedRow[] = [];
  for (const row of yearly.sort((a, b) => a.model_year_from - b.model_year_from)) {
    const last = joined.find(
      (r) =>
        r.alias_of === row.alias_of &&
        r.make === row.make &&
        r.model === row.model &&
        Number(r.model_year_to) + 1 === row.model_year_from,
    );
    if (last) last.model_year_to = row.model_year_to;
    else joined.push({ ...row });
  }
  return joined.map((r) => ({
    ...r,
    slug: slugify('alias', r.make, r.model, r.powertrain, r.variant, r.model_year_from),
  }));
}

export function build(sources: string): { csv: string; rows: number; notes: string[] } {
  const read = (name: string) => readFileSync(join(sources, name), 'utf8');
  const dateOf = (name: string) => (JSON.parse(read(name)) as { dataUpdated: string }).dataUpdated;
  const ademe = ademeRows(read('ademe-cars.csv'), dateOf('ademe-cars.source.json'));
  const rows = [...ademe.rows];
  const notes = [
    `ADEME: left out ${String(ademe.skipped.plugIn)} plug-in hybrid lines and ` +
      `${String(ademe.skipped.noFigure)} lines without a figure.`,
  ];
  if (existsSync(join(sources, 'epa-vehicles.csv'))) {
    rows.push(...epaRows(read('epa-vehicles.csv'), dateOf('epa-vehicles.source.json')));
  } else {
    notes.push(
      'There is no EPA extract (epa-vehicles.csv): no EPA rows, and no alias to an EPA twin.',
    );
  }
  rows.push(...aliasRows(rows));
  rows.sort((a, b) => (String(a.slug) < String(b.slug) ? -1 : 1));
  const csv = toCsv([[...COLUMNS], ...rows.map((r) => COLUMNS.map((c) => r[c]))], ',');
  return { csv, rows: rows.length, notes };
}

export function run(args: string[], sources: string, out: string): string[] {
  const [flag, raw] = args;
  if (flag === '--extract' && raw !== undefined) {
    writeFileSync(join(sources, 'ademe-cars.csv'), ademeExtract(readFileSync(raw, 'utf8')));
  }
  const { csv, rows, notes } = build(sources);
  writeFileSync(out, csv);
  return [...notes, `${out}: ${String(rows)} rows.`];
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const root = join(import.meta.dirname, '..', '..');
  const out = join(root, 'supabase/seed/vehicle_models.csv');
  console.log(run(process.argv.slice(2), join(root, 'tools/data/sources'), out).join('\n'));
}
