// The models the seed keeps (design 04 §7.6, "Scope": about 60 Lebanese-relevant models, PLAN D69). Picked by
// Claude; adding one is a line here, then `--extract` again.

/** ADEME's `Marque`: the name the app shows, and ADEME's `Modèle` values with theirs. */
export const ADEME_MODELS: Record<string, { make: string; models: Record<string, string> }> = {
  AUDI: { make: 'Audi', models: { A3: 'A3', Q3: 'Q3' } },
  'B.M.W.': {
    make: 'BMW',
    models: { '116': '116', '118': '118', '318': '318', '320': '320', X1: 'X1', X3: 'X3' },
  },
  CITROEN: {
    make: 'Citroën',
    models: { C3: 'C3', 'C3 AIRCROSS': 'C3 Aircross', 'C5 AIRCROSS': 'C5 Aircross' },
  },
  DACIA: { make: 'Dacia', models: { SANDERO: 'Sandero', SPRING: 'Spring' } },
  FIAT: { make: 'Fiat', models: { '500': '500', PANDA: 'Panda' } },
  FORD: {
    make: 'Ford',
    models: { FIESTA: 'Fiesta', FOCUS: 'Focus', KUGA: 'Kuga', EXPLORER: 'Explorer' },
  },
  HONDA: {
    make: 'Honda',
    models: { CIVIC: 'Civic', 'CR-V': 'CR-V', 'HR-V': 'HR-V', JAZZ: 'Jazz' },
  },
  HYUNDAI: {
    make: 'Hyundai',
    models: { 'I 10': 'i10', 'I 30': 'i30', 'SANTA FE': 'Santa Fe', TUCSON: 'Tucson' },
  },
  JEEP: { make: 'Jeep', models: { COMPASS: 'Compass', RENEGADE: 'Renegade' } },
  KIA: {
    make: 'Kia',
    models: {
      CEED: 'Ceed',
      EV6: 'EV6',
      NIRO: 'Niro',
      PICANTO: 'Picanto',
      RIO: 'Rio',
      SORENTO: 'Sorento',
      SOUL: 'Soul',
      SPORTAGE: 'Sportage',
      STONIC: 'Stonic',
    },
  },
  'LAND ROVER': { make: 'Land Rover', models: { DEFENDER: 'Defender' } },
  LEXUS: { make: 'Lexus', models: { NX: 'NX', RX: 'RX' } },
  MAZDA: { make: 'Mazda', models: { 'CX-5': 'CX-5' } },
  MERCEDES: { make: 'Mercedes-Benz', models: { 'E 200': 'E 200', 'EQA 250': 'EQA 250' } },
  'M.G.': { make: 'MG', models: { ZS: 'ZS' } },
  MITSUBISHI: { make: 'Mitsubishi', models: { 'SPACE STAR': 'Space Star' } },
  NISSAN: {
    make: 'Nissan',
    models: { JUKE: 'Juke', LEAF: 'Leaf', MICRA: 'Micra', QASHQAI: 'Qashqai' },
  },
  PEUGEOT: {
    make: 'Peugeot',
    models: { '208': '208', '2008': '2008', '308': '308', '3008': '3008', '508': '508' },
  },
  RENAULT: {
    make: 'Renault',
    models: { CAPTUR: 'Captur', CLIO: 'Clio', KOLEOS: 'Koleos', MEGANE: 'Megane', ZOE: 'Zoe' },
  },
  SKODA: { make: 'Skoda', models: { OCTAVIA: 'Octavia', KODIAQ: 'Kodiaq' } },
  SUZUKI: { make: 'Suzuki', models: { IGNIS: 'Ignis', SWIFT: 'Swift', VITARA: 'Vitara' } },
  TESLA: { make: 'Tesla', models: { 'MODEL 3': 'Model 3' } },
  TOYOTA: {
    make: 'Toyota',
    models: { 'C-HR': 'C-HR', CAMRY: 'Camry', YARIS: 'Yaris', 'YARIS CROSS': 'Yaris Cross' },
  },
  VOLKSWAGEN: { make: 'Volkswagen', models: { 'T-ROC': 'T-Roc' } },
};

/** EPA `make` and the start of its `model` names (whole words). */
export const EPA_MODELS: Record<string, readonly string[]> = {
  Chevrolet: ['Malibu', 'Spark', 'Tahoe', 'Trax'],
  Ford: ['Escape', 'Explorer', 'F150', 'Ranger'],
  GMC: ['Yukon'],
  Honda: ['Accord', 'CR-V', 'Civic', 'HR-V'],
  Hyundai: ['Accent', 'Elantra', 'Santa Fe', 'Sonata', 'Tucson'],
  Jeep: ['Cherokee', 'Grand Cherokee', 'Wrangler'],
  Kia: ['Forte', 'Rio', 'Sorento', 'Sportage'],
  Lexus: ['ES', 'LX 570', 'LX 600', 'RX'],
  Mazda: ['3', '6', 'CX-5'],
  Mitsubishi: ['Outlander'],
  Nissan: ['Altima', 'Armada', 'Kicks', 'Rogue', 'Sentra', 'Versa'],
  Tesla: ['Model 3', 'Model Y'],
  Toyota: ['4Runner', 'Camry', 'Corolla', 'Highlander', 'Prius', 'RAV4', 'Tacoma', 'Yaris'],
};

export interface Alias {
  make: string;
  model: string;
  twin: { make: string; model: string; litres?: string };
  from?: number;
  to?: number;
}

/** Lebanese name → twin, bounded by year and engine (design 04 §7.6, research 11 round 2). */
export const ALIASES: readonly Alias[] = [
  { make: 'Nissan', model: 'Sunny', twin: { make: 'Nissan', model: 'Versa' } },
  {
    make: 'Nissan',
    model: 'Patrol',
    twin: { make: 'Nissan', model: 'Armada', litres: '5.6' },
    from: 2017,
    to: 2024,
  },
  { make: 'Nissan', model: 'Patrol', twin: { make: 'Nissan', model: 'Armada' }, from: 2025 },
  {
    make: 'Toyota',
    model: 'Prado',
    twin: { make: 'Toyota', model: '4Runner', litres: '4.0' },
    to: 2023,
  },
  {
    make: 'Toyota',
    model: 'Prado',
    twin: { make: 'Toyota', model: '4Runner', litres: '2.4' },
    from: 2025,
  },
  { make: 'Toyota', model: 'Land Cruiser', twin: { make: 'Lexus', model: 'LX 600' }, from: 2022 },
  { make: 'Toyota', model: 'Hilux', twin: { make: 'Toyota', model: 'Tacoma', litres: '2.7' } },
  { make: 'Nissan', model: 'X-Trail', twin: { make: 'Nissan', model: 'Rogue' } },
  { make: 'Kia', model: 'Cerato', twin: { make: 'Kia', model: 'Forte' } },
  { make: 'Kia', model: 'Morning', twin: { make: 'Kia', model: 'Picanto' } },
];
