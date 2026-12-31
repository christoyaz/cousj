// The car model seed builder (B57; design 04 §7.6, review-log X1-14). Every figure below is synthetic.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ademeExtract,
  ademeRows,
  aliasRows,
  build,
  epaRows,
  parseCsv,
  run,
  type SeedRow,
} from './build-vehicle-models.ts';

const AH =
  'Marque;Modèle;Energie;Carrosserie;Gamme;Cylindrée;Type de boite;Puissance nominale électrique;Conso vitesse mixte Max;Conso elec Max';
const ademe = (...rows: string[]) =>
  [`source_row;${AH}`, ...rows.map((r, i) => `${String(i + 2)};${r}`)].join('\n');
const petrol = 'KIA;PICANTO;ESSENCE;BERLINE;ECONOMIQUE;1197;AUTOMATIQUE;';

const EH = 'id,make,model,year,comb08,combE,fuelType1,atvType,displ,cylinders,trany,VClass';
const epa = (...rows: string[]) => [EH, ...rows].join('\n');
const car = (id: number, make: string, model: string, year: number, mpg: number, displ = '1.6') =>
  `${String(id)},${make},${model},${String(year)},${String(mpg)},0,Regular Gasoline,,${displ},4,Manual 5-spd,Compact Cars`;

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function sources(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'seed-'));
  temps.push(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
const meta = JSON.stringify({ dataUpdated: '2012-02-03' });

describe('parseCsv', () => {
  it('reads quotes, doubled quotes, line breaks in a field, a BOM and CRLF', () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;""y""\nz";2\r\n', ';')).toEqual([{ a: 'x;"y"\nz', b: '2' }]);
  });
  it('gives an empty text for a missing cell and reads no rows from an empty file', () => {
    expect(parseCsv('a,b\n1', ',')).toEqual([{ a: '1', b: '' }]);
    expect(parseCsv('', ',')).toEqual([]);
  });
});

describe('ademeExtract', () => {
  it('keeps listed models on petrol or electricity, trims the columns and drops repeats', () => {
    const raw = [
      `Extra;${AH}`,
      `q;${petrol};5,0;`,
      `r;${petrol};5,0;`,
      'q;KIA;PICANTO;GAZOLE;BERLINE;ECONOMIQUE;1197;MECANIQUE;;4,0;',
      'q;FERRARI;F8;ESSENCE;COUPE;LUXE;3900;AUTOMATIQUE;;13,0;',
    ].join('\n');
    expect(ademeExtract(raw)).toBe(`${ademe(`${petrol};5,0;`)}\n`);
  });
});

describe('ademeRows', () => {
  const rows = (...r: string[]) => ademeRows(ademe(...r), '2012-02-03');

  it('takes WLTP mixed max x 1.20, CO2 from the litres, and only the year of the extract', () => {
    expect(rows(`${petrol};5,0;`).rows).toEqual([
      {
        slug: 'ademe-kia-picanto-ice-1.2-at-2012',
        make: 'Kia',
        model: 'Picanto',
        variant: '1.2 AT',
        model_year_from: 2012,
        model_year_to: 2012,
        alias_of: '',
        powertrain: 'ice',
        fuel_grade: 'ron95',
        category: 'small_city',
        is_category_default: false,
        consumption_source: 'ademe',
        source_ref: 'ademe-car-labelling:row-2',
        source_cycle: 'wltp',
        source_value: '5.0000',
        real_world_factor: '1.200',
        l_per_100km: '6.0000',
        kwh_per_100km: '',
        co2_g_per_km: 141,
        dataset_version: 'ademe-2012-02-03',
        licence_note: 'ADEME Car Labelling, Licence Ouverte 2.0, data of 2012-02-03.',
        active: true,
      },
    ]);
  });

  it('keeps the thirstiest trim of a variant and separates gearboxes', () => {
    const got = rows(
      `${petrol};5,0;`,
      `${petrol};5,5;`,
      `${petrol};5,2;`,
      'KIA;PICANTO;ESSENCE;BERLINE;ECONOMIQUE;1197;MECANIQUE;;4,0;',
    );
    expect(got.rows.map((r) => [r.variant, r.l_per_100km, r.source_ref])).toEqual([
      ['1.2 AT', '6.6000', 'ademe-car-labelling:row-3'],
      ['1.2 MT', '4.8000', 'ademe-car-labelling:row-5'],
    ]);
  });

  it('reads an electric car in Wh/km: kWh per 100 km x 1.20, no fuel, no CO2', () => {
    expect(
      rows(
        'KIA;EV6;ELECTRIC;TS TERRAINS/CHEMINS;SUPERIEURE;0;VARIATION ELECTRIQUE;168,000;;200,000',
      ).rows,
    ).toEqual([
      expect.objectContaining({
        variant: '168 kW',
        powertrain: 'bev',
        fuel_grade: '',
        category: 'electric',
        source_value: '200.0000',
        l_per_100km: '',
        kwh_per_100km: '24.0000',
        co2_g_per_km: '',
      }),
    ]);
  });

  it('leaves out plug-in hybrids (no charge-sustaining figure) and rows without a figure, and counts them', () => {
    const got = rows(
      'KIA;NIRO;ELEC+ESSENC HR;TS TERRAINS/CHEMINS;INFERIEURE;1580;AUTOMATIQUE;;1,0;120,0',
      'KIA;NIRO;ESS+ELEC HNR;TS TERRAINS/CHEMINS;INFERIEURE;1580;VARIATION CONTINUE;;;',
      'KIA;EV6;ELECTRIC;BERLINE;SUPERIEURE;0;VARIATION ELECTRIQUE;;;',
    );
    expect(got.rows).toEqual([]);
    expect(got.skipped).toEqual({ plugIn: 1, noFigure: 2 });
  });

  it('puts a body and class in its category, hybrids by size too', () => {
    const cat = (body: string, gamme: string) =>
      rows(`TOYOTA;CAMRY;ESS+ELEC HNR;${body};${gamme};2487;VARIATION CONTINUE;;5,0;`).rows[0];
    expect(cat('BERLINE', 'INFERIEURE')).toMatchObject({
      powertrain: 'hev',
      category: 'compact',
      variant: '2.5 CVT hybrid',
    });
    expect(cat('BERLINE', 'SUPERIEURE')?.category).toBe('family_sedan');
    expect(cat('TS TERRAINS/CHEMINS', 'MOYENNE INFERIEURE')?.category).toBe('compact_suv');
    expect(cat('TS TERRAINS/CHEMINS', 'LUXE')?.category).toBe('large_suv');
    expect(cat('MINIBUS', 'INFERIEURE')?.category).toBe('large_suv');
    expect(cat('COMBISPACE', 'INFERIEURE')?.category).toBe('compact_suv');
    expect(cat('MINISPACE', 'INFERIEURE')?.category).toBe('small_city');
  });

  it("takes no cabriolet's figure for the ordinary body of the same name", () => {
    const rows = ademeRows(
      ademe('KIA;PICANTO;ESSENCE;CABRIOLET;ECONOMIQUE;1197;AUTOMATIQUE;;9,0;', `${petrol};5,0;`),
      '2026-12-15',
    );
    expect(rows.rows.map((r) => r.l_per_100km)).toEqual(['6.0000']);
  });

  it('keeps no model year before 2005', () => {
    expect(ademeRows(ademe(`${petrol};5,0;`), '2004-12-31').rows).toEqual([]);
  });
});

describe('epaRows', () => {
  it('converts MPG, keeps the thirstiest trim per year and joins equal years', () => {
    const got = epaRows(
      epa(
        car(1, 'Nissan', 'Versa', 2012, 35),
        car(2, 'Nissan', 'Versa', 2012, 30),
        car(3, 'Nissan', 'Versa', 2013, 30),
        car(4, 'Nissan', 'Versa', 2014, 32),
        car(5, 'Nissan', 'Versa', 2004, 20),
      ),
      '2012-02-03',
    );
    expect(
      got.map((r) => [r.model_year_from, r.model_year_to, r.l_per_100km, r.source_ref]),
    ).toEqual([
      [2012, 2013, '7.8405', 'epa:2'],
      [2014, 2014, '7.3505', 'epa:4'],
    ]);
    expect(got[0]).toMatchObject({
      source_cycle: 'epa_label',
      real_world_factor: '1.000',
      variant: '1.6 L 4 cyl MT',
      category: 'compact',
      source_value: '30.0000',
    });
  });

  it('reads electric, hybrid and plug-in cars, and no diesel or other fuel', () => {
    const got = epaRows(
      epa(
        '1,Tesla,Model 3,2020,130,32.18688,Electricity,EV,,,Automatic (A1),Midsize Cars',
        '2,Toyota,Prius,2020,50,0,Regular Gasoline,Hybrid,1.8,4,Automatic (variable gear ratios),Midsize Cars',
        '3,Toyota,RAV4 Prime,2021,38,36,Regular Gasoline,Plug-in Hybrid,2.5,4,Automatic (AV-S6),Small Sport Utility Vehicle 4WD',
        '4,Toyota,Tacoma,2020,20,0,Premium Gasoline,,2.7,4,Automatic 6-spd,Small Pickup Trucks 2WD',
        '5,Toyota,Sequoia,2020,15,0,Diesel,Diesel,5.7,8,Automatic 6-spd,Standard Sport Utility Vehicle 4WD',
        '6,Toyota,Sienna,2020,15,0,CNG,CNG,2.7,4,Automatic 6-spd,Minivan - 2WD',
        '7,Ferrari,F8,2020,15,0,Premium Gasoline,,3.9,8,Automatic 7-spd,Two Seaters',
      ),
      '2012-02-03',
    );
    expect(
      got.map((r) => [r.model, r.powertrain, r.fuel_grade, r.category, r.kwh_per_100km]),
    ).toEqual([
      ['Model 3', 'bev', '', 'electric', '20.0000'],
      ['Prius', 'hev', 'ron95', 'family_sedan', ''],
      ['RAV4 Prime', 'phev', 'ron95', 'compact_suv', ''],
      ['Tacoma', 'ice', 'ron95', 'pickup', ''],
    ]);
  });
});

describe('aliasRows', () => {
  const twins = (): SeedRow[] =>
    epaRows(
      epa(
        car(1, 'Nissan', 'Armada', 2016, 14, '5.6'),
        car(2, 'Nissan', 'Armada', 2017, 15, '5.6'),
        car(3, 'Nissan', 'Armada', 2024, 15, '5.6'),
        car(4, 'Nissan', 'Armada', 2025, 17, '3.5'),
        car(5, 'Toyota', '4Runner 4WD', 2023, 17, '4.0'),
        car(6, 'Toyota', '4Runner 4WD', 2025, 21, '2.4'),
        car(7, 'Nissan', 'Versa', 2020, 30),
      ),
      '2012-02-03',
    );

  it('bounds each alias to its years and engine and points it at the twin', () => {
    const got = aliasRows(twins()).map((r) => [
      r.make,
      r.model,
      r.model_year_from,
      r.model_year_to,
      r.alias_of,
    ]);
    expect(got).toEqual(
      expect.arrayContaining([
        ['Nissan', 'Patrol', 2017, 2017, 'epa-nissan-armada-ice-5.6-l-4-cyl-mt-2017'],
        ['Nissan', 'Patrol', 2024, 2024, 'epa-nissan-armada-ice-5.6-l-4-cyl-mt-2024'],
        ['Nissan', 'Patrol', 2025, 2025, 'epa-nissan-armada-ice-3.5-l-4-cyl-mt-2025'],
        ['Toyota', 'Prado', 2023, 2023, 'epa-toyota-4runner-4wd-ice-4.0-l-4-cyl-mt-2023'],
        ['Toyota', 'Prado', 2025, 2025, 'epa-toyota-4runner-4wd-ice-2.4-l-4-cyl-mt-2025'],
        ['Nissan', 'Sunny', 2020, 2020, 'epa-nissan-versa-ice-1.6-l-4-cyl-mt-2020'],
      ]),
    );
    expect(got).toHaveLength(6);
  });

  it('keeps every year of an alias whose two drivetrains cover different years', () => {
    const rows = epaRows(
      epa(
        car(1, 'Nissan', 'Armada 2WD', 2017, 16, '5.6'),
        car(2, 'Nissan', 'Armada 2WD', 2018, 16, '5.6'),
        car(3, 'Nissan', 'Armada 4WD', 2017, 14, '5.6'),
      ),
      '2012-02-03',
    );
    const got = aliasRows(rows).map((r) => [r.model_year_from, r.model_year_to, r.l_per_100km]);
    // 2017 takes the thirstier drivetrain; 2018 stays.
    expect(got).toEqual([
      [2017, 2017, '16.8010'],
      [2018, 2018, '14.7009'],
    ]);
  });

  it('gives an alias its twin figures and its own slug', () => {
    const [sunny] = aliasRows(twins()).filter((r) => r.model === 'Sunny');
    expect(sunny).toMatchObject({
      slug: 'alias-nissan-sunny-ice-1.6-l-4-cyl-mt-2020',
      l_per_100km: '7.8405',
      consumption_source: 'epa',
    });
  });
});

describe('build', () => {
  it('works without the EPA extract and says so', () => {
    const got = build(
      sources({ 'ademe-cars.csv': ademe(`${petrol};5,0;`), 'ademe-cars.source.json': meta }),
    );
    expect(got.csv.split('\n')[0]).toBe(
      'slug,make,model,variant,model_year_from,model_year_to,alias_of,powertrain,fuel_grade,category,is_category_default,consumption_source,source_ref,source_cycle,source_value,real_world_factor,l_per_100km,kwh_per_100km,co2_g_per_km,dataset_version,licence_note,active',
    );
    expect(got.csv).toContain('"ADEME Car Labelling, Licence Ouverte 2.0, data of 2012-02-03."');
    expect(got.rows).toBe(2); // the Picanto and the Morning alias
    expect(got.notes.join(' ')).toContain('no EPA extract');
  });

  it('adds the EPA rows and aliases when the extract is there, the same text on every run', () => {
    const dir = sources({
      'ademe-cars.csv': ademe(
        `${petrol};5,0;`,
        'KIA;PICANTO;ESSENCE;BERLINE;ECONOMIQUE;998;MECANIQUE;;5,0;',
      ),
      'ademe-cars.source.json': meta,
      'epa-vehicles.csv': epa(car(7, 'Nissan', 'Versa', 2020, 30)),
      'epa-vehicles.source.json': meta,
    });
    const got = build(dir);
    expect(got.rows).toBe(6);
    expect(got.csv).toContain('alias-nissan-sunny-');
    expect(got.csv).toContain('alias-kia-morning-ice-1.0-mt-2012');
    expect(build(dir).csv).toBe(got.csv);
  });
});

describe('run', () => {
  it('writes the seed, and with --extract writes the ADEME extract first', () => {
    const dir = sources({ 'ademe-cars.source.json': meta, 'raw.csv': `${AH}\n${petrol};5,0;\n` });
    const out = join(dir, 'out.csv');
    const said = run(['--extract', join(dir, 'raw.csv')], dir, out);
    expect(readFileSync(join(dir, 'ademe-cars.csv'), 'utf8')).toBe(`${ademe(`${petrol};5,0;`)}\n`);
    expect(readFileSync(out, 'utf8')).toContain('ademe-kia-picanto-ice-1.2-at-2012');
    expect(said.join('\n')).toContain('2 rows');
  });
});

describe('the committed seed', () => {
  it('is what the committed extracts build', () => {
    const root = join(import.meta.dirname, '..', '..');
    expect(readFileSync(join(root, 'supabase/seed/vehicle_models.csv'), 'utf8')).toBe(
      build(join(root, 'tools/data/sources')).csv,
    );
  });
});
